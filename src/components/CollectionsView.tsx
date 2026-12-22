import { useAndroidBackLayer } from '../hooks/useAndroidBack';
import {requestPaymentReceipt} from '../services/paymentReceipts';
import { normalizeEgyptianMobile } from '../services/phoneNumbers';
import React, { useState, useEffect, useMemo } from 'react';
import { createPortal } from 'react-dom';
import { useBodyScrollLock } from '../hooks/useBodyScrollLock';
import { Building, Apartment, Payment, PaymentStatus, UserRole, PaymentAuditLog } from '../types';
import { calculateApartmentFinancials, calculateBuildingFinancials, classifyApartmentPayment, type ApartmentPaymentFilter } from '../services/financialAccounting';
import { 
  Building2, Search, Filter, CheckCircle2, AlertCircle, Clock, 
  DollarSign, UserCheck, Phone, Plus, Edit2, Trash2, Eye, Share2, 
  ArrowUpRight, AlertTriangle, Check, X, Receipt, History, ShieldCheck,
  Calendar, CreditCard, ArrowDownRight, User
} from 'lucide-react';
import { ApartmentDetailsModal } from './ApartmentDetailsModal';
import { ApartmentFormModal } from './ApartmentFormModal';
import { PaymentModal } from './PaymentModal';
import { getStoredSettings } from '../services/storage';

interface CollectionsViewProps {
  currentBuilding: Building;
  apartments: Apartment[];
  payments: Payment[];
  role?: UserRole;
  auditLogs?: PaymentAuditLog[];
  onAddApartment: (apartmentData: Omit<Apartment, 'id'>) => void;
  onUpdateApartment: (id: string, updatedData: Partial<Apartment>) => void;
  onSavePayment: (paymentData: {
    apartmentId: string;
    exceptionalChargeId?: string;
    amount: number;
    date: string;
    month: string;
    method: Payment['method'];
    notes?: string;
    receiptNumber?: string;
    requestId?: string;
  }) => Promise<boolean>;
  onEditPayment: (payment: Payment) => Promise<boolean> | boolean;
  paymentMethods?: string[];
  onDeletePayment: (paymentId: string) => Promise<boolean | void> | void;
  paymentRequest?: number;
  initialPaymentFilter?: ApartmentPaymentFilter;
}

export const CollectionsView: React.FC<CollectionsViewProps> = ({
  currentBuilding,
  apartments,
  payments,
  role = 'manager',
  auditLogs = [],
  onAddApartment,
  onUpdateApartment,
  onSavePayment,
  onEditPayment,
  paymentMethods,
  onDeletePayment, paymentRequest = 0, initialPaymentFilter = 'all',
}) => {
  const [deletingPayment, setDeletingPayment] = useState(false);
  const isManager = role === 'manager';
  const unitLabel = currentBuilding.propertyKind === 'village' ? 'فيلا' : currentBuilding.propertyKind === 'compound' ? 'وحدة' : 'شقة';
  const unitsLabel = currentBuilding.propertyKind === 'village' ? 'الفيلات' : currentBuilding.propertyKind === 'compound' ? 'الوحدات' : 'الشقق';

  // Active view tab: 'apartments' | 'payments' | 'audit'
  const [activeSubTab, setActiveSubTab] = useState<'apartments' | 'payments' | 'audit'>('apartments');

  const [searchTerm, setSearchTerm] = useState('');
  const [statusFilter, setStatusFilter] = useState<ApartmentPaymentFilter>(initialPaymentFilter);
  const [monthFilter, setMonthFilter] = useState<string>('all');
  const [unitPage, setUnitPage] = useState(0);
  const unitsPerPage = 50;

  // Modals state
  const [isAddAptModalOpen, setIsAddAptModalOpen] = useState(false);
  const [editingApartment, setEditingApartment] = useState<Apartment | null>(null);
  const [detailsApartment, setDetailsApartment] = useState<Apartment | null>(null);

  // Payment modal state
  const [isPaymentModalOpen, setIsPaymentModalOpen] = useState(false);
  const [selectedApartmentForPay, setSelectedApartmentForPay] = useState<Apartment | null>(null);
  const [editingPayment, setEditingPayment] = useState<Payment | null>(null);

  // Confirm delete states
  const [paymentToDelete, setPaymentToDelete] = useState<Payment | null>(null);
  useAndroidBackLayer(Boolean(paymentToDelete), () => { if (!deletingPayment) setPaymentToDelete(null); });
  useBodyScrollLock(paymentToDelete !== null);

  // Filter apartments by current building
  const buildingApartments = apartments.filter(
    (a) => !a.buildingId || a.buildingId === currentBuilding.id
  );

  // Filter payments by current building
  const buildingPayments = payments.filter(
    (p) => !p.isAssessment && (!p.buildingId || p.buildingId === currentBuilding.id)
  );


  // Filter audit logs by current building
  const buildingAuditLogs = auditLogs.filter(
    (l) => !l.buildingId || l.buildingId === currentBuilding.id
  );

  // Calculate per-unit financial state once per ledger change, not repeatedly
  // for every filter, row and summary on each render.
  const financialsByApartment = useMemo(() => {
    const grouped = new Map<string, Payment[]>();
    for (const payment of payments) {
      const existing = grouped.get(payment.apartmentId);
      if (existing) existing.push(payment);
      else grouped.set(payment.apartmentId, [payment]);
    }
    return new Map(buildingApartments.map(apt => [
      apt.id, calculateApartmentFinancials(apt, grouped.get(apt.id) || [])
    ] as const));
  }, [apartments, payments, currentBuilding.id]);

  const financialsFor = (apt: Apartment) => financialsByApartment.get(apt.id) ?? calculateApartmentFinancials(apt, []);

  // Calculate unified building financial metrics
  const buildingFin = calculateBuildingFinancials(
    currentBuilding.id,
    apartments,
    payments
  );

  const paymentStateLabels = { paid: 'خالص السداد', unpaid: 'لم يسدد', partial: 'سداد جزئي', unconfigured: 'لم تحدد المستحقات' };
  const paymentStateCounts = buildingApartments.reduce((counts, apt) => {
    counts[classifyApartmentPayment(financialsFor(apt))] += 1;
    return counts;
  }, { paid: 0, unpaid: 0, partial: 0, unconfigured: 0 });
  const paymentFilters = [
    { value: 'all', label: 'الكل', count: buildingApartments.length },
    { value: 'paid', label: 'خالص السداد', count: paymentStateCounts.paid },
    { value: 'unpaid', label: 'لم يسدد', count: paymentStateCounts.unpaid },
    { value: 'partial', label: 'سداد جزئي', count: paymentStateCounts.partial },
  ] as const;
  const normalizeDigits = (text: string) => text.replace(/[٠-٩]/g, digit => String('٠١٢٣٤٥٦٧٨٩'.indexOf(digit)));
  // The numeric part of the unit label, so شقة 2 comes before شقة 10.
  const unitSortValue = (unit: string) => {
    const match = normalizeDigits(String(unit ?? '')).match(/\d+/);
    return match ? Number(match[0]) : null;
  };


  // Filter apartments for display
  const filteredApartments = buildingApartments.filter((apt) => {
    const fin = financialsFor(apt);
    const matchesSearch =
      normalizeDigits(apt.unitNumber).includes(normalizeDigits(searchTerm)) ||
      apt.residentName.toLowerCase().includes(searchTerm.toLowerCase()) ||
      normalizeDigits(apt.residentPhone).includes(normalizeDigits(searchTerm));

    const matchesStatus = statusFilter === 'all' || (statusFilter === 'outstanding' ? fin.remaining > 0 : classifyApartmentPayment(fin) === statusFilter);

    return matchesSearch && matchesStatus;
  }).sort((a, b) => {
    // Order follows the apartment number itself, ascending. A label with no
    // number in it keeps its original place after the numbered ones.
    const an = unitSortValue(a.unitNumber);
    const bn = unitSortValue(b.unitNumber);
    if (an === null && bn === null) return 0;
    if (an === null) return 1;
    if (bn === null) return -1;
    return an - bn;
  });

  const totalUnitPages = Math.max(1, Math.ceil(filteredApartments.length / unitsPerPage));
  const effectiveUnitPage = Math.min(unitPage, totalUnitPages - 1);
  const visibleApartments = filteredApartments.slice(effectiveUnitPage * unitsPerPage, (effectiveUnitPage + 1) * unitsPerPage);
  useEffect(() => { setUnitPage(0); }, [searchTerm, statusFilter, currentBuilding.id]);

  // Filter payments for payments table
  const filteredPayments = buildingPayments.filter((p) => {
    const matchesSearch =
      p.unitNumber.includes(searchTerm) ||
      p.residentName.toLowerCase().includes(searchTerm.toLowerCase()) ||
      (p.receiptNumber && p.receiptNumber.toLowerCase().includes(searchTerm.toLowerCase())) ||
      (p.notes && p.notes.toLowerCase().includes(searchTerm.toLowerCase()));

    const matchesMonth = monthFilter === 'all' || p.month === monthFilter;

    return matchesSearch && matchesMonth;
  });

  // Unique months in payments
  const availableMonths = Array.from(new Set(buildingPayments.map((p) => p.month)));

  // Handlers
  const handleOpenAddPayment = (apt?: Apartment) => {
    setDetailsApartment(null);
    setSelectedApartmentForPay(apt || buildingApartments[0] || null);
    setEditingPayment(null);
    setIsPaymentModalOpen(true);
  };

  useEffect(() => {
    if (paymentRequest > 0) handleOpenAddPayment();
  }, [paymentRequest]);

  const handleOpenEditPayment = (p: Payment) => {
    setDetailsApartment(null);
    setEditingPayment(p);
    setIsPaymentModalOpen(true);
  };

  const handleSaveApartmentForm = (data: {
    unitNumber: string;
    floor: number;
    residentName: string;
    residentPhone: string;
    isOwner: boolean;
    monthlyFee: number;
    status: PaymentStatus;
    overdueMonths: number;
  }) => {
    if (editingApartment) {
      onUpdateApartment(editingApartment.id, data);
      if (detailsApartment && detailsApartment.id === editingApartment.id) {
        setDetailsApartment({ ...detailsApartment, ...data });
      }
      setEditingApartment(null);
    } else {
      onAddApartment({
        ...data,
        buildingId: currentBuilding.id,
        paidAmount: data.status === 'paid' ? data.monthlyFee : 0,
        lastPaymentDate: data.status === 'paid' ? new Date().toISOString().split('T')[0] : undefined,
      });
      setIsAddAptModalOpen(false);
    }
  };

  const handleConfirmDeletePayment = async () => {
    if (!paymentToDelete || deletingPayment) return;
    setDeletingPayment(true);
    try { if (await onDeletePayment(paymentToDelete.id) !== false) setPaymentToDelete(null); }
    finally { setDeletingPayment(false); }
  };

  return (
    <div className="fotouh-collections space-y-4" dir="rtl">
      {/* Top Header & Action Bar */}
      <div className="bg-white p-4 sm:p-5 rounded-3xl border border-slate-200/80 shadow-sm flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2">
            <span className="p-2 rounded-2xl bg-teal-50 text-teal-700">
              <Building2 className="w-5 h-5" />
            </span>
            <div>
              <div className="flex items-center gap-2">
                <h1 className="text-lg sm:text-xl font-bold text-slate-900">سجل {unitsLabel} والتحصيل والمدفوعات</h1>
                <span className="text-xs bg-teal-50 text-teal-700 font-bold px-2.5 py-0.5 rounded-full border border-teal-200">
                  {currentBuilding.name}
                </span>
              </div>
            </div>
          </div>
        </div>

        {isManager && (
          <div className="flex flex-wrap items-center gap-2.5">
            <button
              data-tour="collections-pay" onClick={() => handleOpenAddPayment()}
              className="bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold px-3.5 py-2.5 rounded-xl flex items-center gap-1.5 transition active:scale-95 shadow-sm"
            >
              <DollarSign className="w-4 h-4" />
              <span>تسجيل سداد جديد</span>
            </button>

            <button
              data-tour="collections-add" onClick={() => {
                setEditingApartment(null);
                setIsAddAptModalOpen(true);
              }}
              className="bg-[#0f2537] hover:bg-[#1a3852] text-white text-xs font-bold px-3.5 py-2.5 rounded-xl flex items-center gap-1.5 transition active:scale-95 shadow-sm"
            >
              <Plus className="w-4 h-4 text-teal-300" />
              <span>إضافة {unitLabel}</span>
            </button>
          </div>
        )}
      </div>

      <div data-tour="collections-tabs" role="group" aria-label="أقسام الشقق والتحصيل"
        style={{display:'grid',gridTemplateColumns:`repeat(${isManager ? 3 : 2}, minmax(0, 1fr))`}}
        className="w-full min-w-0 gap-1 rounded-[14px] border border-[#dfe9f5] bg-white p-1 text-[11.5px] font-bold">
        {([
          { id: 'apartments', title: `قائمة ${unitsLabel}`, label: `كشف ${unitsLabel} وسداد الوحدات`, count: buildingApartments.length, icon: Building2 },
          { id: 'payments', title: 'قائمة الإيصالات', label: 'سجل جميع الإيصالات والمدفوعات', count: buildingPayments.length, icon: Receipt },
          { id: 'audit', title: 'قائمة التدقيق', label: 'سجل تدقيق وتعديل الحسابات', count: buildingAuditLogs.length, icon: History },
        ] as const).filter(tab => tab.id !== 'audit' || isManager).map(({ id, title, label, count, icon: Icon }) => {
          const selected = activeSubTab === id;
          return (
            <button key={id} type="button" aria-pressed={selected} aria-label={`${label} (${count})`}
              onClick={() => setActiveSubTab(id)}
              className={`flex min-h-9 min-w-0 items-center justify-center gap-1 rounded-[10px] px-1 py-1.5 text-center leading-tight transition-colors ${selected
                ? 'bg-[#e4f2ff] text-[#147bc6]'
                : 'text-slate-500 hover:bg-slate-50'}`}>
              <Icon aria-hidden="true" className={`size-3.5 shrink-0 ${selected ? 'text-[#147bc6]' : 'text-slate-400'}`} />
              <span className="truncate">{title}</span>
              <span className="tabular-nums opacity-70">{count}</span>
            </button>
          );
        })}
      </div>

      {/* One number, one bar: what is still owed, and how much of the year is in. */}
      <section className="rounded-[20px] border border-[#ccfbf1] bg-[linear-gradient(135deg,#fff,#f6fdfb)] p-4 shadow-[0_3px_12px_#12345a06]">
        <span className="block text-[11px] font-bold text-teal-700">المتبقي على {unitsLabel}</span>
        <div className="mt-1 flex items-end justify-between gap-2">
          <strong className="text-[32px] font-black leading-tight text-[#0c2850] tabular-nums">
            {buildingFin.totalRemaining.toLocaleString()} <small className="text-[12px] font-semibold text-slate-500">ج.م</small>
          </strong>
          <span className="pb-1 text-[11px] font-bold text-slate-500">{buildingFin.collectionRate}% محصّل</span>
        </div>
        <div className="mt-2.5 h-2.5 overflow-hidden rounded-full bg-[#e6eef6]" role="progressbar" aria-valuenow={buildingFin.collectionRate} aria-valuemin={0} aria-valuemax={100} aria-label="نسبة التحصيل">
          <span className="block h-full rounded-full bg-[linear-gradient(90deg,#0e9a8c,#0f766e)]" style={{ width: `${Math.min(100, Math.max(0, buildingFin.collectionRate))}%` }} />
        </div>
        <p className="m-0 mt-2 text-center text-[11.5px] font-semibold text-slate-600">
          <b className="text-[#0c2850]">{buildingFin.totalExpectedDues.toLocaleString()}</b> مستحق · <b className="text-[#0c2850]">{buildingFin.totalCollected.toLocaleString()}</b> مدفوع · <b className="text-[#0c2850]">{buildingApartments.length.toLocaleString()}</b> {unitLabel}
        </p>
      </section>
      {activeSubTab === 'apartments' && <section className="payment-status-filters" aria-label="تصفية الشقق حسب السداد">
        <div className="payment-status-options" role="group" aria-label="حالة السداد">
          {paymentFilters.map(filter => <button key={filter.value} type="button" className="payment-status-button" data-payment-status={filter.value}
            aria-pressed={statusFilter === filter.value} onClick={() => setStatusFilter(filter.value)}>
            <span className="payment-status-label">{filter.label}</span><strong>{filter.count.toLocaleString('ar-EG')}</strong>
          </button>)}
        </div>
        {paymentStateCounts.unconfigured > 0 && <p className="mt-1 text-xs text-slate-500">الشقق بدون مستحقات محددة تظهر في «الكل».</p>}
      </section>}

      {/* Search and Filters Bar */}
      <div className="bg-white p-3.5 rounded-2xl border border-slate-200/80 shadow-2xs flex flex-col sm:flex-row gap-3 items-center justify-between">
        <div className="relative w-full sm:w-80">
          <input
            type="text"
            data-tour="collections-search" value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            placeholder={
              activeSubTab === 'payments'
                ? 'بحث بالشقة، الساكن، رقم الإيصال أو الملاحظات...'
                : 'بحث برقم الشقة، اسم الساكن، أو الهاتف...'
            }
            className="w-full text-xs bg-slate-50 pr-8 pl-3 py-2.5 rounded-xl border border-slate-200 focus:outline-none focus:ring-2 focus:ring-teal-500/20 focus:border-teal-600"
          />
          <Search className="w-4 h-4 text-slate-400 absolute right-2.5 top-1/2 -translate-y-1/2" />
        </div>

        <div className="flex items-center gap-2 w-full sm:w-auto overflow-x-auto no-scrollbar text-xs">
          {activeSubTab === 'payments' ? (
            <select
              value={monthFilter}
              onChange={(e) => setMonthFilter(e.target.value)}
              className="bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 text-xs font-semibold text-slate-700 focus:outline-none"
            >
              <option value="all">جميع الشهور والدورات ({buildingPayments.length})</option>
              {availableMonths.map((m) => (
                <option key={m} value={m}>
                  دورة {m}
                </option>
              ))}
            </select>
          ) : null}
        </div>
      </div>

      {/* Confirmation Modal for Deleting a Payment */}
      {paymentToDelete && createPortal(
        <div dir="rtl" className="fixed inset-0 z-[100] bg-[#0f2537]/70 backdrop-blur-xs flex items-center justify-center p-4 overflow-y-auto">
          <div className="bg-white rounded-3xl max-w-md w-full max-h-[calc(100dvh-2rem)] overflow-y-auto p-4 sm:p-5 shadow-2xl border border-rose-300 space-y-4" dir="rtl" role="alertdialog" aria-modal="true" aria-labelledby="delete-payment-title">
            <div className="flex items-start gap-3 text-rose-950">
              <div className="w-10 h-10 rounded-2xl bg-rose-100 text-rose-700 flex items-center justify-center shrink-0">
                <AlertTriangle className="w-5 h-5" />
              </div>
              <div className="space-y-2 flex-1 min-w-0">
                <h3 id="delete-payment-title" className="font-bold text-base text-rose-900">تأكيد حذف دفعة السداد</h3>
                <p className="text-xs text-rose-700 leading-relaxed">
                  هل أنت متأكد من حذف هذه الدفعة نهائياً؟ يرجى مراجعة تفاصيلها:
                </p>
                <div className="bg-rose-50/60 p-3 rounded-xl border border-rose-200 grid grid-cols-2 gap-3 text-xs">
                  <div className="min-w-0">
                    <span className="text-slate-500 block text-[10px]">المبلغ:</span>
                    <span className="font-bold text-rose-700 text-sm">{paymentToDelete.amount.toLocaleString()} ج.م</span>
                  </div>
                  <div className="min-w-0">
                    <span className="text-slate-500 block text-[10px]">الشقة:</span>
                    <span className="font-bold text-slate-800">{paymentToDelete.unitNumber}</span>
                  </div>
                  <div className="min-w-0">
                    <span className="text-slate-500 block text-[10px]">رقم الإيصال:</span>
                    <span className="font-mono text-slate-700 font-bold break-all" dir="ltr">{paymentToDelete.receiptNumber || 'بدون إيصال'}</span>
                  </div>
                  <div className="min-w-0">
                    <span className="text-slate-500 block text-[10px]">الدورة والتاريخ:</span>
                    <span className="block text-slate-700 break-words">{paymentToDelete.month}</span>
                    <span className="block text-slate-600 mt-1" dir="ltr">{paymentToDelete.date}</span>
                  </div>
                </div>
                <p className="text-[11px] text-rose-600 font-medium">
                  ⚠️ سيتم خصم هذا المبلغ فوراً من خزينة العمارة وإعادة احتساب المتبقي للشقة وتوثيق العملية في سجل التدقيق.
                </p>
              </div>
            </div>
            <div className="flex flex-wrap items-center justify-end gap-2 pt-3 border-t border-slate-100">
              <button
                type="button"
                onClick={() => setPaymentToDelete(null)}
                className="px-4 py-3 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-bold"
              >
                إلغاء
              </button>
              <button
                type="button"
                disabled={deletingPayment} onClick={handleConfirmDeletePayment}
                className="px-4 py-3 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-bold shadow-sm"
              >
                تأكيد حذف الدفعة
              </button>
            </div>
          </div>
        </div>, document.body
      )}

      {/* SUBTAB 1: APARTMENTS VIEW */}
      {activeSubTab === 'apartments' && (
        <div className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-600" aria-live="polite" data-payment-filter-summary>
            <strong>{statusFilter === 'outstanding' ? `${unitsLabel} التي عليها متبقي` : statusFilter === 'all' ? `كل ${unitsLabel}` : paymentStateLabels[statusFilter]} · {filteredApartments.length.toLocaleString('ar-EG')} {unitLabel}</strong>
            <span>المتبقي: {filteredApartments.reduce((sum, apt) => sum + financialsFor(apt).remaining, 0).toLocaleString('ar-EG')} ج.م</span>
            {statusFilter === 'outstanding' && <button type="button" onClick={() => setStatusFilter('all')} className="min-h-11 font-bold text-teal-700">عرض كل الشقق</button>}
          </div>
          {filteredApartments.length === 0 ? (
            <div className="bg-white p-8 rounded-3xl border border-slate-200 text-center text-slate-400 text-xs space-y-2">
              <Building2 className="w-8 h-8 text-slate-300 mx-auto" />
              <p>لا توجد {unitsLabel} مطابقة للبحث أو الفلتر المختار.</p>
            </div>
          ) : (
            visibleApartments.map((apt) => {
              const fin = financialsFor(apt);
              const paymentState = classifyApartmentPayment(fin);
              const isPaid = paymentState === 'paid';
              const isOverdue = fin.status === 'overdue';

              return (
                <article key={apt.id} className="apartment-compact-card rounded-[18px] border border-[#e6eef7] bg-white px-3.5 py-3 shadow-[0_2px_8px_#12345a05]">
                  <div className="flex items-center gap-3">
                    <button type="button" onClick={() => setDetailsApartment(apt)} title="عرض كشف حساب وتفاصيل الشقة والإيصالات" className="min-h-11 min-w-0 flex-1 text-right">
                      <span className="block truncate text-[13.5px] font-bold text-[#0c2850]">{unitLabel} {apt.unitNumber.replace('شقة ', '')} · {apt.residentName || 'بيانات الساكن غير مسجلة'}</span>
                      <span className="mt-1.5 inline-flex items-center gap-1.5">
                        <span data-payment-status={paymentState} className={`apartment-payment-state rounded-full px-2 py-0.5 text-[10.5px] font-bold ${isPaid ? 'bg-[#e9f9f1] text-[#0f8a5f]' : isOverdue ? 'bg-[#ffe9ec] text-[#c2344a]' : 'bg-[#fff4e3] text-[#b45309]'}`}>{paymentStateLabels[paymentState]}</span>
                        <span className="text-[10.5px] text-slate-400">{fin.allPayments.length ? `${fin.allPayments.length} إيصال` : 'بدون إيصالات'}</span>
                      </span>
                    </button>
                    <span className="shrink-0 text-left">
                      <b className={`block text-[15px] font-black tabular-nums ${fin.remaining > 0 ? 'text-[#0c2850]' : 'text-slate-300'}`}>{fin.remaining.toLocaleString()}</b>
                      <small className={`block text-[10px] font-semibold ${fin.creditBalance > 0 ? 'text-teal-700' : 'text-slate-400'}`}>{fin.creditBalance > 0 ? `دائن ${fin.creditBalance.toLocaleString()}` : 'متبقي'}</small>
                    </span>
                    {isManager && <button type="button" onClick={() => handleOpenAddPayment(apt)} title="قيد دفعة سداد جديدة لهذه الشقة" className="min-h-11 shrink-0 rounded-[13px] bg-teal-700 px-4 text-[12.5px] font-bold text-white">سداد</button>}
                  </div>
                </article>
              );
            })
          )}
          {filteredApartments.length > unitsPerPage && (
            <nav aria-label={`صفحات ${unitsLabel}`} className="flex items-center justify-center gap-3 rounded-2xl border border-slate-200 bg-white p-2 text-xs">
              <button type="button" disabled={effectiveUnitPage===0} onClick={()=>setUnitPage(page=>Math.max(0,page-1))} className="min-h-11 rounded-lg bg-slate-100 px-4 font-bold disabled:opacity-40">السابق</button>
              <span>صفحة {effectiveUnitPage+1} من {totalUnitPages}</span>
              <button type="button" disabled={effectiveUnitPage>=totalUnitPages-1} onClick={()=>setUnitPage(page=>Math.min(totalUnitPages-1,page+1))} className="min-h-11 rounded-lg bg-slate-100 px-4 font-bold disabled:opacity-40">التالي</button>
            </nav>
          )}
        </div>
      )}

      {/* SUBTAB 2: ALL PAYMENTS & RECEIPTS VIEW */}
      {activeSubTab === 'payments' && (
        <div className="bg-white rounded-2xl border border-slate-200/80 shadow-2xs overflow-hidden">
          <div className="p-4 border-b border-slate-100 flex items-center justify-between">
            <div>
              <h3 className="font-bold text-sm text-slate-900 flex items-center gap-2">
                <Receipt className="w-4 h-4 text-teal-600" />
                <span>سجل الإيصالات والمدفوعات الشامل</span>
              </h3>
              <p className="text-xs text-slate-500">
                عرض تفصيلي لجميع الدفعات مع إمكانية تعديل المبلغ والتاريخ والإيصال أو الحذف
              </p>
            </div>
            {isManager && (
              <button
                onClick={() => handleOpenAddPayment()}
                className="bg-teal-600 hover:bg-teal-700 text-white font-bold text-xs px-3.5 py-2 rounded-xl flex items-center gap-1.5 transition active:scale-95 shadow-sm"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>قيد سداد جديد</span>
              </button>
            )}
          </div>

          {filteredPayments.length === 0 ? (
            <div className="p-8 text-center text-slate-400 text-xs">
              لا توجد دفعات مطابقة لخيارات البحث أو الفلتر المختار.
            </div>
          ) : (
            <div className="overflow-hidden">
              {/* Phones get four readable columns and every value folded into the row's
                  second line; from sm up the full eight-column table is shown. */}
              <table className="w-full table-fixed text-[11px] text-right border-collapse sm:text-xs">
                <thead className="bg-slate-50 border-b border-slate-200 text-slate-600 font-bold">
                  <tr>
                    <th className="hidden p-3 sm:table-cell">رقم الإيصال</th>
                    <th className="w-[36%] p-2 sm:w-auto sm:p-3">{unitLabel} والشاغل</th>
                    <th className="w-[16%] p-2 sm:w-auto sm:p-3">المبلغ</th>
                    <th className="hidden p-3 sm:table-cell">دورة / شهر الاستحقاق</th>
                    <th className="w-[20%] p-2 sm:w-auto sm:p-3">التاريخ</th>
                    <th className="hidden p-3 sm:table-cell">طريقة السداد</th>
                    {isManager && <th className="w-[28%] p-2 text-center sm:w-[128px] sm:p-3">الإجراءات</th>}
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {filteredPayments.map((p) => (
                    <tr key={p.id} className="hover:bg-slate-50/70 transition">
                      <td className="hidden p-3 font-mono font-bold text-slate-800 sm:table-cell">
                        {p.isHistorical ? (p.paymentType==='exceptional'?'سداد استثنائي سابق':'رصيد سابق') : p.receiptNumber || 'بدون إيصال'}
                      </td>
                      <td className="p-2 sm:p-3">
                        <span className="block truncate font-bold text-slate-900">{p.unitNumber}</span>
                        <span className="block truncate text-[10.5px] text-slate-500 sm:text-[11px]">{p.residentName}</span>
                        <span className="mt-0.5 block truncate text-[9.5px] text-slate-400 sm:hidden">
                          {p.isHistorical ? (p.paymentType==='exceptional'?'سداد استثنائي سابق':'رصيد سابق') : p.receiptNumber || 'بدون إيصال'} · دورة {p.month}
                        </span>
                      </td>
                      <td className="p-2 font-bold text-teal-700 font-mono text-[11.5px] whitespace-nowrap sm:p-3 sm:text-sm">
                        {p.amount.toLocaleString()}
                      </td>
                      <td className="hidden p-3 sm:table-cell">
                        <span className="bg-slate-100 text-slate-700 font-semibold px-2 py-0.5 rounded-md text-[11px]">{p.month}</span>
                      </td>
                      <td className="whitespace-nowrap p-2 font-mono text-[9.5px] text-slate-600 sm:p-3 sm:text-[11px]">
                        <span className="sm:hidden">{p.date.length>=10 ? `${p.date.slice(8,10)}/${p.date.slice(5,7)}/${p.date.slice(2,4)}` : p.date}</span>
                        <span className="hidden sm:inline">{p.date}</span>
                      </td>
                      <td className="hidden p-3 sm:table-cell">
                        <span className="bg-teal-50 text-teal-700 font-bold px-2 py-0.5 rounded-full text-[10px] border border-teal-200">{p.method}</span>
                      </td>
                      {isManager && (
                        <td className="overflow-hidden p-1.5 sm:p-3">
                          {/* One control per line, small enough to sit inside the column. */}
                          <div className="flex min-w-0 flex-col items-stretch gap-1">
                            {!p.isHistorical&&!p.isAssessment&&<button type="button" onClick={()=>requestPaymentReceipt(p.id)} aria-label="عرض إيصال السداد" title="عرض إيصال السداد" className="min-h-7! w-full rounded-lg bg-teal-50 px-1 text-[10px] font-bold leading-tight text-teal-800 sm:min-h-11! sm:rounded-xl sm:px-3 sm:text-xs"><span className="sm:hidden">إيصال</span><span className="hidden sm:inline">عرض إيصال السداد</span></button>}
                            {p.isHistorical ? <span className="text-[9.5px] leading-tight text-slate-500">{p.paymentType==='exceptional'?'سداد استثنائي سابق من نقل الحسابات':'يُعدّل من توزيع الرصيد السابق في بيانات العمارة'}</span> : <div className="flex min-w-0 flex-col gap-1">
                              <button
                                onClick={() => handleOpenEditPayment(p)}
                                title="تعديل تفاصيل الدفعة"
                                aria-label="تعديل تفاصيل الدفعة"
                                className="min-h-7! w-full min-w-0 rounded-lg bg-slate-100 px-1 text-[10px] font-bold text-slate-700 transition hover:bg-teal-50 hover:text-teal-700 sm:min-h-11! sm:rounded-xl sm:px-2.5 sm:text-[11px]"
                              >
                                <span className="flex min-w-0 items-center justify-center gap-0.5">
                                  <Edit2 className="w-3 h-3 shrink-0 text-teal-600" />
                                  <span className="truncate text-[9.5px] sm:text-[11px]">تعديل</span>
                                </span>
                              </button>
                              <button
                                onClick={() => setPaymentToDelete(p)}
                                title="حذف هذه الدفعة"
                                aria-label="حذف هذه الدفعة"
                                className="min-h-7! w-full rounded-lg bg-rose-50 px-1 text-[10px] font-bold text-rose-600 transition hover:bg-rose-100 sm:min-h-11! sm:rounded-xl"
                              >
                                <span className="flex items-center justify-center gap-0.5">
                                  <Trash2 className="w-3 h-3 shrink-0" />
                                  <span className="hidden sm:inline">حذف</span>
                                </span>
                              </button>
                            </div>}
                          </div>
                        </td>
                      )}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* SUBTAB 3: AUDIT LOG VIEW (Manager Only) */}
      {activeSubTab === 'audit' && isManager && (
        <div className="bg-white rounded-2xl border border-slate-200/80 shadow-2xs overflow-hidden">
          <div className="p-4 border-b border-slate-100">
            <h3 className="font-bold text-sm text-slate-900 flex items-center gap-2">
              <History className="w-4 h-4 text-teal-600" />
              <span>سجل العمليات المالية</span>
            </h3>
            <p className="text-xs text-slate-500">
              سجل مركزي من الخادم يوثق السداد والمصروفات والبيانات السابقة والجديدة. أحدث ٥٠٠ عملية.
            </p>
          </div>

          {buildingAuditLogs.length === 0 ? (
            <div className="p-8 text-center text-slate-400 text-xs">
              لا توجد عمليات تعديل أو حذف مسجلة في سجل التدقيق حتى الآن.
            </div>
          ) : (
            <div className="overflow-hidden">
              <table className="w-full table-fixed text-[11px] text-right border-collapse sm:text-xs">
                <thead className="bg-slate-50 border-b border-slate-200 text-slate-600 font-bold">
                  <tr>
                    <th className="w-[16%] p-2 sm:w-auto sm:p-3">نوع العملية</th>
                    <th className="w-[14%] p-2 sm:w-auto sm:p-3">الوحدة</th>
                    <th className="w-[26%] p-2 sm:w-auto sm:p-3">تفاصيل التغيير</th>
                    <th className="hidden p-3 sm:table-cell">القائم بالعملية</th>
                    <th className="w-[20%] p-2 sm:w-auto sm:p-3">التاريخ</th>
                    <th className="hidden p-3 sm:table-cell">الملاحظات</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {buildingAuditLogs.map((log) => {
                    const isCreate = log.action === 'create';
                    const isUpdate = log.action === 'update';
                    const isDelete = log.action === 'delete';
                    return (
                      <tr key={log.id} className="hover:bg-slate-50/70 transition">
                        <td className="p-2 sm:p-3">
                          <span className={`inline-flex items-center whitespace-nowrap px-1.5 py-0.5 rounded-full font-bold text-[9.5px] sm:px-2 sm:text-[10px] ${isCreate?'bg-emerald-50 text-emerald-700 border border-emerald-200':isUpdate?'bg-amber-50 text-amber-700 border border-amber-200':'bg-rose-50 text-rose-700 border border-rose-200'}`}>
                            {isCreate ? 'إضافة' : isUpdate ? 'تعديل' : 'حذف'}
                          </span>
                        </td>
                        <td className="p-2 font-bold text-slate-800 sm:p-3"><span className="block truncate">{log.unitNumber}</span></td>
                        <td className="p-2 font-mono sm:p-3">
                          {isUpdate && log.previousData && log.newData && (
                            <span className="block text-[10px] leading-tight sm:text-[11px]">
                              <span className="block text-slate-400 line-through">{log.previousData.amount?.toLocaleString()} ج.م</span>
                              <span className="block font-bold text-teal-700">{log.newData.amount?.toLocaleString()} ج.م</span>
                            </span>
                          )}
                          {isDelete && log.previousData && <span className="block text-[10px] font-bold text-rose-600 sm:text-[11px]">حذف: {log.previousData.amount?.toLocaleString()} ج.م</span>}
                          {isCreate && log.newData && <span className="block text-[10px] font-bold text-emerald-700 sm:text-[11px]">إضافة: {log.newData.amount?.toLocaleString()} ج.م</span>}
                          <span className="mt-0.5 block truncate text-[9.5px] text-slate-400 sm:hidden">{log.performedBy}</span>
                        </td>
                        <td className="hidden p-3 text-slate-700 font-medium sm:table-cell">{log.performedBy}</td>
                        <td className="p-2 font-mono text-[10px] text-slate-500 sm:p-3 sm:text-[11px]">
                          <span className="block">{new Date(log.timestamp).toLocaleDateString('ar-EG')}</span>
                          <span className="block text-slate-400">{new Date(log.timestamp).toLocaleTimeString('ar-EG', {hour:'2-digit',minute:'2-digit'})}</span>
                        </td>
                        <td className="hidden p-3 text-slate-600 sm:table-cell" title={log.notes || undefined}><span className="block truncate">{log.notes || '-'}</span></td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* Add / Edit Apartment Modal */}
      {isAddAptModalOpen && (
        <ApartmentFormModal
          isOpen={isAddAptModalOpen}
          onClose={() => {
            setIsAddAptModalOpen(false);
            setEditingApartment(null);
          }}
          apartmentToEdit={editingApartment}
          buildingId={currentBuilding.id}
          onSave={handleSaveApartmentForm}
        />
      )}

      {/* Payment Recording / Editing Modal */}
      {isPaymentModalOpen && (
        <PaymentModal
          isOpen={isPaymentModalOpen}
          onClose={() => {
            setIsPaymentModalOpen(false);
            setSelectedApartmentForPay(null);
            setEditingPayment(null);
          }}
          apartments={buildingApartments}
          selectedApartment={selectedApartmentForPay}
          editingPayment={editingPayment}
          onSavePayment={async (pData) => {
            if (editingPayment) {
              return await onEditPayment({
                ...editingPayment,
                ...pData,
              });
            } else {
              const saved = await onSavePayment(pData);
              if (!saved) return false;
              const prefs = getStoredSettings();
              const apt = buildingApartments.find((item) => item.id === pData.apartmentId);
              // Same rule as the manual share: normalise first, and stay silent when the
              // stored number cannot be a valid Egyptian mobile.
              const receiptMobile = normalizeEgyptianMobile(apt?.residentPhone);
              if (prefs.autoWhatsAppReceipt && apt && receiptMobile.ok) {
                const phone = receiptMobile.e164.replace('+', '');
                const receiptText = [
                  `إيصال سداد - ${currentBuilding.name}`,
                  `اسم الساكن: ${apt.residentName}`,
                  `رقم الشقة: ${apt.unitNumber}`,
                  `المبلغ المدفوع: ${Number(pData.amount).toLocaleString('ar-EG')} ج.م`,
                  `عن: ${pData.month}`,
                  `تاريخ السداد: ${pData.date}`,
                  `طريقة السداد: ${pData.method}`,
                  `رقم الإيصال: ${pData.receiptNumber || 'غير محدد'}`,
                  'شكراً لكم - إدارة العقار',
                ].join('\\n');
                window.open(`https://wa.me/${phone}?text=${encodeURIComponent(receiptText)}`, '_blank', 'noopener,noreferrer');
              }
              return true;
            }
          }}
          existingPayments={payments}
          paymentMethods={paymentMethods}
        />
      )}


      {detailsApartment && (
        <ApartmentDetailsModal
          isOpen={!!detailsApartment}
          onClose={() => setDetailsApartment(null)}
          apartment={buildingApartments.find((a) => a.id === detailsApartment.id) || detailsApartment}
          payments={payments}
          buildingName={currentBuilding.name}
          role={role}
          onEditApartment={(apt) => {
            setDetailsApartment(null);
            setEditingApartment(apt);
            setIsAddAptModalOpen(true);
          }}
          onOpenAddPaymentForApt={(apt) => handleOpenAddPayment(apt)}
          onEditPayment={(p) => handleOpenEditPayment(p)}
          onDeletePayment={(pId) => onDeletePayment(pId)}
        />
      )}
    </div>
  );
};
