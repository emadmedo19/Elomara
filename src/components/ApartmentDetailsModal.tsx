import { useAndroidBackLayer } from '../hooks/useAndroidBack';
import {requestPaymentReceipt} from '../services/paymentReceipts';
import { useBodyScrollLock } from '../hooks/useBodyScrollLock';
import React, { useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Apartment, Payment, UserRole } from '../types';
import { calculateApartmentFinancials } from '../services/financialAccounting';
import { normalizeEgyptianMobile } from '../services/phoneNumbers';
import { 
  Building2, User, Phone, DollarSign, Calendar, CheckCircle2, 
  AlertCircle, Clock, Edit2, Trash2, Plus, X, 
  Receipt, ArrowDownRight, Share2, AlertTriangle, ShieldCheck, CreditCard
} from 'lucide-react';

interface ApartmentDetailsModalProps {
  isOpen: boolean;
  onClose: () => void;
  apartment: Apartment | null;
  payments: Payment[];
  buildingName: string;
  role?: UserRole;
  onEditApartment: (apartment: Apartment) => void;
  onOpenAddPaymentForApt: (apartment: Apartment) => void;
  onEditPayment: (payment: Payment) => void;
  onDeletePayment: (paymentId: string) => Promise<boolean | void> | void;
}

export const ApartmentDetailsModal: React.FC<ApartmentDetailsModalProps> = ({
  isOpen,
  onClose,
  apartment,
  payments,
  buildingName,
  role = 'manager',
  onEditApartment,
  onOpenAddPaymentForApt,
  onEditPayment,
  onDeletePayment,
}) => {
  const [paymentToDelete, setPaymentToDelete] = useState<Payment | null>(null);
  const [deleteError, setDeleteError] = useState('');
  const [deletingPayment, setDeletingPayment] = useState(false);
  const [showAllPayments, setShowAllPayments] = useState(false);
  const [statementPhoneError, setStatementPhoneError] = useState('');
  const cancelDeleteRef = useRef<HTMLButtonElement>(null);
  useLayoutEffect(() => {
    if (!isOpen || !paymentToDelete) return;
    const trigger = document.activeElement as HTMLElement | null;
    cancelDeleteRef.current?.focus();
    return () => { trigger?.focus({ preventScroll: true }); };
  }, [isOpen, paymentToDelete]);
  const detailsScrollRef = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    if (isOpen && apartment?.id) {
      detailsScrollRef.current?.scrollTo({ top: 0, behavior: 'instant' });
    }
  }, [isOpen, apartment?.id]);
  useLayoutEffect(() => { setShowAllPayments(false); setStatementPhoneError(''); }, [apartment?.id, isOpen]);
  useBodyScrollLock(isOpen && Boolean(apartment));

  useAndroidBackLayer(isOpen && Boolean(apartment), () => {
    if (paymentToDelete) {
      if (!deletingPayment) setPaymentToDelete(null);
    } else onClose();
  });
  if (!isOpen || !apartment) return null;

  const isManager = role === 'manager';

  // Calculate unified financials strictly according to standard formulas:
  // Total Due = monthlyFee * (overdueMonths || 1)
  // Total Paid = sum of all payments for apartment
  // Remaining = max(0, Total Due - Total Paid)
  // Credit Balance = max(0, Total Paid - Total Due)
  const fin = calculateApartmentFinancials(apartment, payments);
  const aptPayments = fin.allPayments;
  // Ledger is shown newest-first; the three most recent stay on screen and the rest open on demand.
  const aptPaymentsNewestFirst = [...aptPayments].sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime());
  const visiblePayments = showAllPayments ? aptPaymentsNewestFirst : aptPaymentsNewestFirst.slice(0, 3);

  const sendWhatsAppReceipt = () => {
    const text = encodeURIComponent(
      `السلام عليكم ${apartment.residentName} المحترم،\nتحية طيبة من إدارة ${buildingName}.\nموقف حساب ${apartment.unitNumber}:\n• المستحق: ${fin.totalDue.toLocaleString()} ج.م\n• المسدد: ${fin.totalPaid.toLocaleString()} ج.م\n• المتبقي: ${fin.remaining.toLocaleString()} ج.م${
        fin.creditBalance > 0 ? `\n• رصيد دائن (مقدم): ${fin.creditBalance.toLocaleString()} ج.م` : ''
      }\n• الحالة: ${fin.status === 'paid' ? 'خالص السداد ✓' : fin.status === 'overdue' ? `متأخر (${fin.overdueMonths || 1} شهر)` : 'سداد جزئي'}\nشكراً لتعاونكم وحرصكم الدائم.`
    );
    // WhatsApp refuses a number without a country code, so the stored number is
    // normalised first. When it cannot be a real Egyptian mobile we say so here
    // instead of opening a chat WhatsApp will reject.
    const mobile = normalizeEgyptianMobile(apartment.residentPhone);
    if (!mobile.ok) {
      setStatementPhoneError(
        mobile.reason === 'missing'
          ? `مفيش رقم موبايل مسجل لساكن ${apartment.unitNumber}. ضيفه من «تعديل بيانات الشقة» عشان الكشف يتبعت.`
          : `الرقم المسجل ${mobile.shown} مش رقم موبايل مصري صحيح. صحّحه من «تعديل بيانات الشقة» عشان الكشف يتبعت.`
      );
      return;
    }
    setStatementPhoneError('');
    window.open(`https://wa.me/${mobile.e164.replace('+', '')}?text=${text}`, '_blank');
  };

  // Keep viewport positioning independent of the animated collections screen.
  return createPortal(
    <div dir="rtl" role="dialog" aria-modal="true" aria-label="تفاصيل الشقة" className="fixed inset-0 z-[70] bg-[#0f2537]/70 backdrop-blur-xs flex items-center justify-center p-3 sm:p-4">
      <div inert={Boolean(paymentToDelete)} ref={detailsScrollRef} className="bg-white rounded-3xl w-full max-w-2xl p-4 sm:p-6 shadow-2xl border border-slate-200 max-h-[90dvh] overflow-y-auto overscroll-contain flex flex-col">
        {/* Header */}
        <div className="flex items-center justify-between pb-3 border-b border-slate-100">
          <div className="flex items-center gap-2.5">
            <div className="w-10 h-10 rounded-2xl bg-teal-50 text-teal-700 flex items-center justify-center font-bold text-sm">
              {apartment.unitNumber.slice(0, 4)}
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h3 className="font-bold text-base text-slate-900">{apartment.unitNumber}</h3>
                <span className="text-[10px] bg-slate-100 text-slate-700 px-2 py-0.5 rounded-full font-bold">
                  الدور {apartment.floor}
                </span>
                <span
                  className={`text-[10px] font-bold px-2 py-0.5 rounded-full ${
                    apartment.isOwner
                      ? 'bg-indigo-50 text-indigo-700 border border-indigo-200'
                      : 'bg-amber-50 text-amber-700 border border-amber-200'
                  }`}
                >
                  {apartment.isOwner ? 'مالك وحدة' : 'مستأجر'}
                </span>
              </div>
              <p className="text-xs text-slate-500">{buildingName}</p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="p-1.5 rounded-xl text-slate-400 hover:text-slate-700 hover:bg-slate-100 transition"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Delete Payment Confirmation Alert Modal */}
        {paymentToDelete && createPortal(
          <div dir="rtl" className="fixed inset-0 z-[80] bg-[#0f2537]/70 backdrop-blur-xs flex items-center justify-center p-3 sm:p-4" onKeyDown={(event) => {
            if (event.key === 'Escape' && !deletingPayment) {
              event.stopPropagation();
              setPaymentToDelete(null);
            }
            if (event.key === 'Tab') {
              const buttons = event.currentTarget.querySelectorAll<HTMLButtonElement>('button');
              const target = event.shiftKey ? buttons[0] : buttons[buttons.length - 1];
              if (document.activeElement === target) {
                event.preventDefault();
                (event.shiftKey ? buttons[buttons.length - 1] : buttons[0])?.focus();
              }
            }
          }}>
          <div role="alertdialog" aria-modal="true" aria-labelledby="apartment-delete-payment-title" aria-describedby="apartment-delete-payment-description" className="w-full max-w-lg max-h-[90dvh] overflow-y-auto overscroll-contain p-4 rounded-2xl bg-rose-50 border-2 border-rose-300 space-y-3 animate-in fade-in shadow-sm">
            <div className="flex items-start gap-3 text-rose-950">
              <div className="w-9 h-9 rounded-xl bg-rose-100 text-rose-700 flex items-center justify-center shrink-0 mt-0.5">
                <AlertTriangle className="w-5 h-5" />
              </div>
              <div className="space-y-1.5 flex-1">
                <strong id="apartment-delete-payment-title" className="block text-sm font-bold text-rose-900">
                  تأكيد حذف دفعة سداد للشقة
                </strong>
                <p id="apartment-delete-payment-description" className="text-xs text-rose-700 leading-relaxed">
                  أنت على وشك حذف دفعة سداد مسجلة. يرجى مراجعة تفاصيل الدفعة قبل التأكيد:
                </p>
                <div className="bg-white p-3 rounded-xl border border-rose-200 grid grid-cols-2 gap-2 text-xs">
                  <div>
                    <span className="text-slate-500 block text-[10px]">المبلغ المحذوف:</span>
                    <span className="font-bold text-rose-700 text-sm">{paymentToDelete.amount.toLocaleString()} ج.م</span>
                  </div>
                  <div>
                    <span className="text-slate-500 block text-[10px]">الشقة المستهدفة:</span>
                    <span className="font-bold text-slate-800">{apartment.unitNumber} ({apartment.residentName})</span>
                  </div>
                  <div>
                    <span className="text-slate-500 block text-[10px]">رقم الإيصال:</span>
                    <span className="font-mono text-slate-700 font-bold">{paymentToDelete.receiptNumber || 'بدون إيصال'}</span>
                  </div>
                  <div>
                    <span className="text-slate-500 block text-[10px]">دورة / تاريخ السداد:</span>
                    <span className="text-slate-700">{paymentToDelete.month} • {paymentToDelete.date}</span>
                  </div>
                </div>
                <p className="text-[11px] text-rose-600 font-medium">
                  ⚠️ سيتم خصم هذا المبلغ فوراً من رصيد الخزينة وإعادة احتساب المتبقي للشقة بدقة وتسجيل العملية في سجل التدقيق.
                </p>
              </div>
            </div>
            {deleteError && <p role="alert" className="text-sm text-rose-800">{deleteError}</p>}
            <div className="flex items-center justify-end gap-2 pt-2 border-t border-rose-200">
              <button
                type="button"
                ref={cancelDeleteRef}
                disabled={deletingPayment} onClick={() => setPaymentToDelete(null)}
                className="px-4 py-2 rounded-xl bg-white text-slate-700 text-xs font-bold border border-slate-300 hover:bg-slate-50"
              >
                إلغاء
              </button>
              <button
                type="button"
                disabled={deletingPayment}
                onClick={async () => {
                  if (deletingPayment) return;
                  setDeletingPayment(true); setDeleteError('');
                  try { if (await onDeletePayment(paymentToDelete.id) !== false) setPaymentToDelete(null); else setDeleteError('تعذر حذف الدفعة. حاول مرة أخرى.'); }
                  catch { setDeleteError('تعذر الاتصال. لم يتم تأكيد الحذف.'); }
                  finally { setDeletingPayment(false); }
                }}
                className="px-4 py-2 rounded-xl bg-rose-600 text-white text-xs font-bold hover:bg-rose-700 shadow-sm"
              >
                تأكيد حذف الدفعة نهائياً
              </button>
            </div>
          </div>
          </div>, document.body
        )}

        {/* What is still owed on this apartment, and how the figure is built */}
        <section className="mt-4 rounded-[20px] border border-[#efdfc6] bg-[linear-gradient(135deg,#fff,#fff8ed)] p-4 shadow-[0_3px_12px_#14355206]">
          <span className="block text-[11px] font-bold text-[#b45309]">المتبقي على {apartment.unitNumber}</span>
          <strong className="mt-1 block text-[30px] font-black leading-tight text-[#0c2850] tabular-nums">{fin.remaining.toLocaleString()} <small className="text-[12px] font-semibold text-slate-500">ج.م</small></strong>
          {fin.creditBalance > 0 && <p className="m-0 mt-1 text-[11px] font-bold text-teal-700">رصيد دائن {fin.creditBalance.toLocaleString()} ج.م يترحّل للشهر الجاي</p>}
          {isManager && <button type="button" onClick={() => onOpenAddPaymentForApt(apartment)} className="mt-3 min-h-11 w-full rounded-[13px] bg-teal-700 text-[13px] font-bold text-white">تسجيل سداد جديد</button>}
        </section>

        <section className="mt-3 rounded-[20px] border border-[#dfe9f5] bg-white p-4 shadow-[0_3px_12px_#12345a06]">
          <h3 className="m-0 text-[12.5px] font-extrabold text-[#0c2850]">إزاي اتكوّن المبلغ</h3>
          <div className="mt-1">
            <div className="flex items-center justify-between border-t border-[#f1f5f9] py-2 text-[12px] first:border-t-0">
              <span className="font-semibold text-slate-500">اشتراك شهري {Number(apartment.monthlyFee || 0).toLocaleString()} × {Math.max(1, fin.overdueMonths || 1)} شهر</span>
              <b className="tabular-nums text-[#0c2850]">{fin.totalDue.toLocaleString()}</b>
            </div>
            <div className="flex items-center justify-between border-t border-[#f1f5f9] py-2 text-[12px]">
              <span className="font-semibold text-slate-500">إجمالي المستحق</span>
              <b className="tabular-nums text-[#0c2850]">{fin.totalDue.toLocaleString()}</b>
            </div>
            <div className="flex items-center justify-between border-t border-[#f1f5f9] py-2 text-[12px]">
              <span className="font-semibold text-slate-500">المدفوع ({aptPayments.length} {aptPayments.length === 1 ? 'إيصال' : 'إيصالات'})</span>
              <b className="tabular-nums text-teal-700">− {fin.totalPaid.toLocaleString()}</b>
            </div>
            <div className="flex items-center justify-between border-t border-dashed border-[#e2e8f0] pt-2.5 text-[12px]">
              <span className="font-bold text-slate-600">المتبقي</span>
              <b className="tabular-nums text-[#0c2850]">{fin.remaining.toLocaleString()}</b>
            </div>
          </div>
        </section>

        {/* Financial & Resident Info Grid */}
        <div className="my-4 grid grid-cols-2 sm:grid-cols-4 gap-2.5">
          {/* Resident Info */}
          <div className="bg-slate-50 p-3 rounded-2xl border border-slate-200/80">
            <span className="text-[10px] text-slate-500 block">الشاغل والتواصل</span>
            <span className="font-bold text-xs text-slate-900 block mt-0.5 truncate">{apartment.residentName}</span>
            <span className="text-[10px] text-slate-500 font-mono block mt-0.5">{apartment.residentPhone}</span>
          </div>

          {/* Dues */}
          <div className="bg-slate-50 p-3 rounded-2xl border border-slate-200/80">
            <span className="text-[10px] text-slate-500 block">إجمالي المستحق</span>
            <span className="font-bold text-sm text-slate-900 block mt-0.5">
              {fin.totalDue.toLocaleString()} ج.م
            </span>
            <span className="text-[10px] text-slate-400 block mt-0.5">
              {fin.overdueMonths > 1
                ? `${fin.overdueMonths} شهور اشتراك`
                : 'الاشتراك الشهري'}
            </span>
          </div>

          {/* Total Paid & Remaining */}
          <div className="bg-teal-50/60 p-3 rounded-2xl border border-teal-200">
            <span className="text-[10px] text-teal-700 block font-medium">المسدد / المتبقي</span>
            <span className="font-bold text-xs text-teal-900 block mt-0.5">
              مسدد: {fin.totalPaid.toLocaleString()} ج.م
            </span>
            <span className={`text-xs font-bold block mt-0.5 ${fin.remaining > 0 ? 'text-rose-600' : 'text-emerald-700'}`}>
              متبقي: {fin.remaining.toLocaleString()} ج.م
            </span>
          </div>

          {/* Status Badge & Credit Balance */}
          <div
            className={`p-3 rounded-2xl border ${
              fin.status === 'paid'
                ? 'bg-emerald-50/80 border-emerald-300 text-emerald-900'
                : fin.status === 'overdue'
                ? 'bg-rose-50/80 border-rose-300 text-rose-900'
                : 'bg-amber-50/80 border-amber-300 text-amber-900'
            }`}
          >
            <span className="text-[10px] block font-medium">حالة الحساب</span>
            <div className="flex items-center gap-1 mt-0.5">
              {fin.status === 'paid' && <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 shrink-0" />}
              {fin.status === 'overdue' && <AlertCircle className="w-3.5 h-3.5 text-rose-600 shrink-0" />}
              {fin.status === 'pending' && <Clock className="w-3.5 h-3.5 text-amber-600 shrink-0" />}
              <span className="font-bold text-xs">
                {fin.status === 'paid' && 'خالص السداد ✓'}
                {fin.status === 'overdue' && `متأخر (${fin.overdueMonths || 1} شهر)`}
                {fin.status === 'pending' && 'سداد جزئي'}
              </span>
            </div>
            {fin.creditBalance > 0 ? (
              <span className="text-[10px] text-indigo-700 font-bold block mt-1">
                رصيد دائن: +{fin.creditBalance.toLocaleString()} ج.م
              </span>
            ) : (
              <span className="text-[10px] text-slate-500 block mt-1">
                {fin.lastPaymentDate ? `آخر سداد: ${fin.lastPaymentDate}` : 'لا يوجد سداد سابق'}
              </span>
            )}
          </div>
        </div>

        {/* Credit Balance Notice Banner if Overpaid */}
        {fin.creditBalance > 0 && (
          <div className="mb-3 p-3 rounded-2xl bg-indigo-50 border border-indigo-200 text-indigo-900 flex items-center justify-between text-xs animate-in fade-in">
            <div className="flex items-center gap-2">
              <ShieldCheck className="w-4 h-4 text-indigo-600 shrink-0" />
              <div>
                <span className="font-bold">رصيد دائن (مقدم): </span>
                <span className="font-mono font-bold text-indigo-700">+{fin.creditBalance.toLocaleString()} ج.م</span>
                <span className="block text-[11px] text-indigo-600">
                  مبلغ زائد عن المستحقات المسجلة، مصدره دورة {fin.advanceCreditOrigin?.month || 'سداد سابق'}.
                </span>
              </div>
            </div>
          </div>
        )}

        {/* Bottom actions: edit the apartment, or send its statement to the resident */}
        <div className="grid grid-cols-1 gap-2 pb-3 sm:grid-cols-2 border-b border-slate-100">
          {isManager && (
            <button
              onClick={() => onEditApartment(apartment)}
              className="min-h-11 rounded-[13px] border border-[#dfe9f5] bg-white px-3 text-[12px] font-bold text-[#0c2850] flex items-center justify-center gap-1.5"
            >
              <Edit2 className="w-3.5 h-3.5" />
              <span>تعديل بيانات الشقة</span>
            </button>
          )}
          <button
            onClick={sendWhatsAppReceipt}
            className="min-h-11 rounded-[13px] border border-[#bfe8d5] bg-[#f2fbf7] px-3 text-[12px] font-bold text-[#0f766e] flex items-center justify-center gap-1.5"
            title="إرسال موقف حساب الشقة لساكنها على واتساب"
          >
            <Share2 className="w-3.5 h-3.5" />
            <span>إرسال كشف حساب الشقة</span>
          </button>
          {statementPhoneError && (
            <p role="alert" className="m-0 col-span-full rounded-[13px] border border-[#f6d5c4] bg-[#fff7f2] px-3 py-2 text-[11.5px] font-semibold text-[#a3441c]">{statementPhoneError}</p>
          )}
        </div>

        {payments.some(p => p.apartmentId === apartment.id && p.isAssessment && !p.assessmentCancelled) && <section className="my-4 space-y-2 rounded-2xl border border-amber-200 bg-amber-50 p-3">
          <h4 className="text-xs font-bold text-amber-900">مستحقات التحصيل الاستثنائي</h4>
          {payments.filter(p => p.apartmentId === apartment.id && p.isAssessment && !p.assessmentCancelled).map(charge => {
            const paid = aptPayments.filter(p => p.exceptionalChargeId === charge.id).reduce((sum,p) => sum + p.amount,0);
            return <div key={charge.id} className="text-xs leading-6 text-slate-700">
              <strong>{charge.notes || 'تحصيل استثنائي'}</strong>
              <p>المطلوب: {charge.amount.toLocaleString()} ج.م • المسدد: {paid.toLocaleString()} ج.م • المتبقي: {Math.max(0,charge.amount-paid).toLocaleString()} ج.م</p>
            </div>;
          })}
        </section>}

        {/* Payments History Ledger Table */}
        <div className="my-4 space-y-2.5 flex-1">
          <div className="flex items-center justify-between">
            <h4 className="m-0 text-[12.5px] font-extrabold text-[#0c2850] flex items-center gap-1.5">
              <Receipt className="w-4 h-4 text-teal-600" />
              <span>سجل الدفعات ({aptPayments.length})</span>
            </h4>
            <span className="text-[11px] font-semibold text-slate-500">
              المسدد <strong className="font-bold text-teal-700 tabular-nums">{fin.totalPaid.toLocaleString()}</strong> ج.م
            </span>
          </div>

          {aptPayments.length === 0 ? (
            <div className="text-center py-6 bg-slate-50 rounded-2xl border border-slate-200 text-slate-400 text-xs">
              لا توجد إيصالات سداد مسجلة لهذه الشقة بعد. اضغط "تسجيل سداد" لقيد دفعة.
            </div>
          ) : (
            <div className="space-y-2 max-h-[35vh] overflow-y-auto pr-1">
              {visiblePayments.map((p) => (
                <div key={p.id} className="rounded-[16px] border border-[#e6eef7] bg-white p-3">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-[14px] font-black tabular-nums text-[#0c2850]">{p.amount.toLocaleString()} <small className="text-[10px] font-semibold text-slate-400">ج.م</small></span>
                        <span className="rounded-full bg-[#e4f2ff] px-2 py-0.5 text-[10px] font-bold text-[#147bc6]">{p.method}</span>
                      </div>
                      <div className="mt-1 flex flex-wrap items-center gap-x-1.5 text-[10.5px] text-slate-500">
                        <span>{p.date}</span>
                        <span className="text-slate-300">•</span>
                        <span className="font-mono">{p.isHistorical ? (p.paymentType === 'exceptional' ? 'سداد استثنائي سابق' : 'رصيد سابق') : p.receiptNumber || 'بدون إيصال'}</span>
                        <span className="text-slate-300">•</span>
                        <span>دورة {p.month}</span>
                      </div>
                      {p.notes && <p className="m-0 mt-1 truncate text-[10.5px] text-slate-500">{p.notes}</p>}
                    </div>
                    <div className="flex shrink-0 items-center gap-1">
                      {!p.isHistorical && !p.isAssessment && (
                        <button type="button" onClick={() => requestPaymentReceipt(p.id)} aria-label="عرض إيصال السداد" title="عرض إيصال السداد" className="min-h-9 rounded-xl bg-teal-50 px-2.5 text-[11px] font-bold text-teal-800">إيصال</button>
                      )}
                      {isManager && !p.isHistorical && (
                        <>
                          <button type="button" onClick={() => onEditPayment(p)} title="تعديل المبلغ أو التاريخ أو الإيصال" className="grid h-9 w-9 place-items-center rounded-xl bg-slate-100 text-slate-600">
                            <Edit2 className="h-3.5 w-3.5" />
                          </button>
                          <button type="button" onClick={() => { setDeleteError(''); setPaymentToDelete(p); }} title="حذف هذه الدفعة" className="grid h-9 w-9 place-items-center rounded-xl bg-rose-50 text-rose-600">
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </>
                      )}
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}
          {aptPayments.length > 3 && (
            <button
              type="button"
              onClick={() => setShowAllPayments((v) => !v)}
              className="min-h-11 w-full rounded-[13px] border border-[#dfe9f5] bg-white text-[12px] font-bold text-[#147bc6]"
            >
              {showAllPayments ? 'إخفاء الدفعات الأقدم' : `كل الدفعات (${aptPayments.length})`}
            </button>
          )}
        </div>

        {/* Footer */}
        <div className="pt-3 border-t border-slate-100 flex items-center justify-end">
          <button
            onClick={onClose}
            className="px-5 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 font-bold text-xs"
          >
            إغلاق
          </button>
        </div>
      </div>
    </div>, document.body
  );
};
