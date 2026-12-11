import { useAndroidBackLayer } from '../hooks/useAndroidBack';
import {calculateReport,type ReportSelection} from '../services/reportAccounting';
import { HistoricalOpeningSummary } from './HistoricalOpeningSummary';
import React, { useState } from 'react';
import { buildStatementPrintHtml } from '../services/statementPrinting';
import { Printer as NativePrinter } from '@capgo/capacitor-printer';
import { Building, Apartment, Expense, Payment } from '../types';
import { calculateApartmentFinancials } from '../services/financialAccounting';
import { Printer, Download, X, CheckCircle2, ShieldCheck } from 'lucide-react';

interface PdfStatementModalProps {
  building: Building;
  apartments: Apartment[];
  payments?: Payment[];
  expenses: Expense[];
  selection?:ReportSelection;
  onClose: () => void;
}

export const PdfStatementModal: React.FC<PdfStatementModalProps> = ({
  building,
  apartments,
  payments = [],
  expenses,
  onClose,selection,
}) => {
  const today=new Date().toLocaleDateString('en-CA');
  const selected=selection?.buildingId===building.id?selection:{scope:'all' as const,buildingId:building.id,startDate:today,endDate:today};
  const {startDate,endDate}=selected;
  const report=calculateReport(building,payments,expenses,selected);
  const {totalInflow,totalOutflow,openingBalance,closingBalance}=report;
  const netSurplus=report.netSurplus;
  const periodPayments=report.selectedPayments;
  const periodExpenses=report.selectedExpenses;
  const formatDate = (date: string) => new Date(date + 'T12:00:00').toLocaleDateString('ar-EG', { day: 'numeric', month: 'long', year: 'numeric' });
  const statementMonth = report.all?'الحسابات كاملة — حتى '+formatDate(today):startDate.slice(0, 7) === endDate.slice(0, 7) && startDate.endsWith('-01') &&
    Number(endDate.slice(8)) === new Date(Number(endDate.slice(0, 4)), Number(endDate.slice(5, 7)), 0).getDate()
    ? new Date(startDate + 'T12:00:00').toLocaleDateString('ar-EG', { month: 'long', year: 'numeric' })
    : formatDate(startDate) + ' - ' + formatDate(endDate);
  const referenceNumber = 'FTU-' + startDate.replace(/-/g, '') + '-' + endDate.replace(/-/g, '') + '-' + building.id.slice(0, 6).toUpperCase();

  const [isGeneratingPdf, setIsGeneratingPdf] = useState(false);
  const [pdfError, setPdfError] = useState('');

  const handlePrint = async () => {
    if (isGeneratingPdf) return;
    const element = document.getElementById('printable-statement');
    if (!element) {
      setPdfError('تعذر العثور على كشف الحساب للطباعة.');
      return;
    }

    setIsGeneratingPdf(true);
    setPdfError('');
    try {
      if (document.fonts?.ready) await document.fonts.ready;
      const name = `كشف حساب ${building.name || 'العمارة'}`;
      const html = await buildStatementPrintHtml(element, name);
      await NativePrinter.printHtml({ name, html });
    } catch (error) {
      console.error('Native printing failed:', error);
      setPdfError('تعذر فتح شاشة الطباعة. تأكد من تثبيت خدمة الطباعة على الهاتف ثم حاول مرة أخرى.');
    } finally {
      setIsGeneratingPdf(false);
    }
  };

  useAndroidBackLayer(true, onClose);
  return (
    <div className="fixed inset-0 z-50 bg-[#0f2537]/80 backdrop-blur-sm flex items-center justify-center p-2 sm:p-4 overflow-y-auto">
      <div className="bg-white rounded-2xl w-full max-w-5xl p-4 sm:p-8 shadow-2xl border border-slate-300 my-auto text-slate-800 animate-in fade-in zoom-in-95 print:w-full print:max-w-none print:p-0 print:border-none print:shadow-none print:m-0">
        {/* Action Top Bar (Hidden during print) */}
        <div className="flex items-center justify-between pb-4 border-b border-slate-200 mb-6 print:hidden">
          <div className="flex items-center gap-2">
            <span className="p-2 rounded-xl bg-[#0f2537] text-teal-300">
              <Printer className="w-5 h-5" />
            </span>
            <div>
              <h2 className="font-bold text-base text-slate-900">معاينة وطباعة كشف الحساب المالي</h2>
              <p className="text-xs text-slate-500">جاهز للتصدير كملف PDF والطباعة لأعضاء اتحاد الشاغلين</p>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <button
              onClick={handlePrint}
              disabled={isGeneratingPdf}
              className="bg-[#0f2537] hover:bg-[#1a3852] disabled:opacity-60 text-white font-bold text-xs px-4 py-2 rounded-xl flex items-center gap-1.5 transition active:scale-95 shadow-sm"
            >
              <Printer className="w-4 h-4 text-teal-300" />
              <span>{isGeneratingPdf ? 'جارٍ فتح الطباعة...' : 'طباعة / حفظ PDF'}</span>
            </button>
            <button
              onClick={onClose}
              aria-label="إغلاق معاينة كشف الحساب"
              className="min-h-11 min-w-11 p-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 transition"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {pdfError && (
          <div className="mb-3 rounded-lg bg-rose-50 border border-rose-200 text-rose-700 text-sm p-3 text-right" role="alert">
            {pdfError}
          </div>
        )}

        {/* Printable Official Statement Sheet */}
        <div className="space-y-6 text-right font-sans" id="printable-statement">
          {/* Document Header */}
          <div data-statement-header className="flex items-center justify-between border-b-2 border-[#0f2537] pb-4">
            <div className="flex items-center gap-3">
              <img
                src="/icon.png"
                alt="شعار برج الفتوح"
                className="w-12 h-12 rounded-xl object-cover shadow-sm border border-slate-200"
              />
              <div>
                <h1 className="text-xl font-bold text-[#0f2537]">اتحاد شاغلي {building.name}</h1>
                <p className="text-xs text-slate-500">{building.address}</p>
                <p className="text-[11px] text-slate-400">مشهر طبقاً لأحكام القانون رقم 119 لسنة 2008 ولائحته التنفيذية</p>
              </div>
            </div>

            <div className="text-left">
              <span className="text-xs font-bold text-[#0f2537] block">كشف حساب الدورة المالية</span>
              <span className="text-sm font-bold text-teal-700 block">{statementMonth}</span>
              <span className="text-[10px] text-slate-400 font-mono block">رقم المرجع: {referenceNumber}</span>
            </div>
          </div>

          {/* KPI Mini Bento in Statement */}
          <div data-statement-kpis className="grid grid-cols-4 gap-3 text-center">
            <div className="p-3 rounded-xl bg-slate-50 border border-slate-200">
              <span className="text-[11px] text-slate-500 block">إجمالي التحصيلات</span>
              <span className="text-base font-bold text-slate-900 block mt-0.5">{totalInflow.toLocaleString()} ج.م</span>
            </div>
            <div className="p-3 rounded-xl bg-slate-50 border border-slate-200">
              <span className="text-[11px] text-slate-500 block">إجمالي المصروفات</span>
              <span className="text-base font-bold text-rose-600 block mt-0.5">{totalOutflow.toLocaleString()} ج.م</span>
            </div>
            <div className="p-3 rounded-xl bg-slate-50 border border-slate-200">
              <span className="text-[11px] text-slate-500 block">{report.all?'صافي التحصيلات والمصروفات':'صافي حركة الفترة'}</span>
              <span className="text-base font-bold text-emerald-600 block mt-0.5">{netSurplus.toLocaleString()} ج.م</span>
            </div>
            <div className="p-3 rounded-xl bg-teal-50/70 border border-teal-200">
              <span className="text-[11px] text-teal-800 block">{report.all?'رصيد الخزينة الحالي':'الرصيد الختامي للفترة'}</span>
              <span className="text-base font-bold text-teal-900 block mt-0.5">{closingBalance.toLocaleString()} ج.م</span>
            </div>
          </div>

          <p className="text-[11px] text-slate-500">الرصيد الافتتاحي المحسوب: {openingBalance.toLocaleString()} ج.م (يُراجع عند وجود أرصدة أو تسويات غير مسجلة).</p>
          <HistoricalOpeningSummary building={building} payments={report.rows} included={report.all}/>{report.all&&<p data-print-cash-note className="text-[11px] text-slate-600">التحصيلات القديمة داخلة في رصيد الخزينة عند البداية، ولا تُضاف ثانية. الحركة النقدية بعد التسجيل: {report.cashMovement.toLocaleString()} ج.م.</p>}{report.all&&report.unassignedExceptional>0&&<p className="text-[11px] text-slate-600">يوجد سداد استثنائي سابق بإجمالي {report.unassignedExceptional.toLocaleString()} ج.م غير موزع على شقق في السجلات القديمة؛ مدرج في الإجمالي فقط.</p>}
          {/* Section 1: Collections Table */}
          <div>
            <h3 className="font-bold text-sm text-[#0f2537] mb-2 flex items-center gap-1.5">
              <span>أولاً: بيان المستحقات والسداد لكل شقة</span>
            </h3>
            <div className="statement-table-scroll w-full max-w-full overflow-x-auto overscroll-x-contain rounded-xl" style={{ WebkitOverflowScrolling: "touch", direction: "rtl" }}><table className="w-full text-xs text-right border-collapse border border-slate-200 rounded-xl overflow-hidden min-w-[760px]" style={{ width: "100%", tableLayout: "fixed", direction: "rtl" }}>
              <thead className="bg-[#0f2537] text-white">
                <tr>
                  <th className="p-2 border border-slate-300">الوحدة</th>
                  <th className="p-2 border border-slate-300">اسم الشاغل / المالك</th>
                  <th className="p-2 border border-slate-300">المستحق الحالي*</th>
                  <th className="p-2 border border-slate-300">{report.all?'إجمالي المسدد القديم والجديد':'المسدد خلال الفترة'}</th>
                  <th className="p-2 border border-slate-300">المتبقي الحالي*</th>
                  <th className="p-2 border border-slate-300">رصيد دائن حالي*</th>
                  <th className="p-2 border border-slate-300">الحالة الحالية*</th>
                  <th className="p-2 border border-slate-300">تاريخ السداد</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {[...apartments].sort((a, b) => a.unitNumber.localeCompare(b.unitNumber, 'ar', { numeric: true, sensitivity: 'base' })).map((apt) => {
                  const fin = calculateApartmentFinancials(apt, report.rows);
                  const aptPeriodPayments = periodPayments.filter(p => p.apartmentId === apt.id);
                  const periodPaid = aptPeriodPayments.reduce((sum, p) => sum + (Number(p.amount) || 0), 0);
                  const lastPeriodPayment = [...aptPeriodPayments].sort((x, y) => y.date.localeCompare(x.date))[0];
                  return (
                    <tr key={apt.id} data-statement-unit={apt.unitNumber} className="hover:bg-slate-50">
                      <td className="p-2 font-bold border border-slate-200">{apt.unitNumber}</td>
                      <td className="p-2 border border-slate-200">{apt.residentName}</td>
                      <td className="p-2 border border-slate-200 font-mono">{fin.totalDue.toLocaleString()} ج.م</td>
                      <td className="p-2 border border-slate-200 font-mono font-bold text-teal-700">
                        {periodPaid.toLocaleString()} ج.م
                      </td>
                      <td className="p-2 border border-slate-200 font-mono font-bold text-rose-600">
                        {fin.remaining > 0 ? `${fin.remaining.toLocaleString()} ج.م` : '0 ج.م'}
                      </td>
                      <td className="p-2 border border-slate-200 font-mono text-indigo-700 font-bold">
                        {fin.creditBalance > 0 ? `+${fin.creditBalance.toLocaleString()} ج.م` : '-'}
                      </td>
                      <td className="p-2 border border-slate-200">
                        {fin.status === 'paid' ? (
                          <span className="text-emerald-700 font-bold">خالص السداد ✓</span>
                        ) : fin.status === 'overdue' ? (
                          <span className="text-rose-600 font-bold">متأخر ({fin.overdueMonths || 1} شهر)</span>
                        ) : (
                          <span className="text-amber-700 font-bold">سداد جزئي</span>
                        )}
                      </td>
                      <td className="p-2 border border-slate-200 font-mono text-slate-500">
                        {lastPeriodPayment?.date || '-'}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table></div>
          </div>

          <p className="text-[11px] text-slate-500">* المستحق والمتبقي والحالة تعكس الوضع الحالي، وليست أرصدة تاريخية. {report.all?'المسدد يشمل التسويات القديمة والإيصالات الجديدة.':'المسدد وتاريخ السداد والمصروفات تخص الفترة المختارة.'}</p>
          {/* Section 2: Itemized Expenditures */}
          <div>
            <h3 className="font-bold text-sm text-[#0f2537] mb-2 flex items-center gap-1.5">
              <span>ثانياً: بيان المصروفات وفواتير الصيانة الدورية</span>
            </h3>
            <div className="statement-table-scroll w-full max-w-full overflow-x-auto overscroll-x-contain rounded-xl" style={{ WebkitOverflowScrolling: "touch", direction: "rtl" }}><table className="w-full text-xs text-right border-collapse border border-slate-200 rounded-xl overflow-hidden min-w-[760px]" style={{ width: "100%", tableLayout: "fixed", direction: "rtl" }}>
              <thead className="bg-[#0f2537] text-white">
                <tr>
                  <th className="p-2 border border-slate-300">البند والبيان</th>
                  <th className="p-2 border border-slate-300">التصنيف</th>
                  <th className="p-2 border border-slate-300">الجهة / المورد</th>
                  <th className="p-2 border border-slate-300">التاريخ</th>
                  <th className="p-2 border border-slate-300">المبلغ</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {report.all&&report.historicalExpenses>0&&<tr data-print-historical-expenses><td className="p-2 border border-slate-200">مصروفات سابقة — إجمالي مسجل عند البداية</td><td className="p-2 border border-slate-200">حسابات قديمة</td><td className="p-2 border border-slate-200">—</td><td className="p-2 border border-slate-200">قبل التسجيل</td><td className="p-2 border border-slate-200">{report.historicalExpenses.toLocaleString()} ج.م</td></tr>}
                {periodExpenses.map((exp) => (
                  <tr key={exp.id} className="hover:bg-slate-50">
                    <td className="p-2 font-bold border border-slate-200">{exp.title}</td>
                    <td className="p-2 border border-slate-200">{exp.category}</td>
                    <td className="p-2 border border-slate-200">{exp.vendor}</td>
                    <td className="p-2 border border-slate-200 font-mono text-slate-500">{exp.date}</td>
                    <td className="p-2 border border-slate-200 font-mono font-bold text-rose-600">
                      {exp.amount.toLocaleString()} ج.م
                    </td>
                  </tr>
                ))}
              </tbody>
            </table></div>
          </div>

          {/* Spaces for signatures after manual review */}
          <div data-statement-signatures className="pt-6 border-t border-slate-300 grid grid-cols-3 gap-6 text-center text-xs">
            <div>
              <span className="text-slate-500 block mb-6">أمين صندوق العمارة:</span>
              <p className="font-bold text-slate-900 border-t border-dashed border-slate-400 pt-1">
                اسم أمين الصندوق
              </p>
            </div>
            <div>
              <span className="text-slate-500 block mb-6">مراقب الحسابات / لجنة المراجعة:</span>
              <p className="font-bold text-slate-900 border-t border-dashed border-slate-400 pt-1">
                اسم مراقب الحسابات
              </p>
            </div>
            <div>
              <span className="text-slate-500 block mb-6">ختم الاتحاد بعد المراجعة:</span>
              <div className="w-20 h-20 mx-auto rounded-full border-2 border-dashed border-teal-600/40 flex items-center justify-center text-[10px] text-teal-800 font-bold p-1">
                مكان الختم
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
