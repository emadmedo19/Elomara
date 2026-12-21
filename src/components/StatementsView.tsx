import React, { useMemo, useState } from 'react';
import { ArrowDownLeft, ReceiptText, Wallet, FileText } from 'lucide-react';
import type { Apartment, Building, Expense, Payment } from '../types';

type Props = { building: Building; apartments: Apartment[]; payments: Payment[]; expenses: Expense[]; onBack: () => void };

const money = (n: number) => Number(n || 0).toLocaleString('ar-EG', { maximumFractionDigits: 2 });
const card = 'rounded-[20px] border border-[#dfe9f5] bg-white shadow-[0_3px_12px_#12345a06]';

export function StatementsView({ building, apartments, payments, expenses, onBack }: Props) {
  const [unit, setUnit] = useState<string>('');
  const fee = Number(apartments[0]?.monthlyFee || building.monthlyTarget || 0);
  const months = useMemo(() => {
    const start = building.collectionStartMonth || '';
    if (!start) return 1;
    const [sy, sm] = start.split('-').map(Number);
    const now = new Date();
    return Math.max(1, (now.getFullYear() - sy) * 12 + (now.getMonth() + 1 - sm) + 1);
  }, [building.collectionStartMonth]);

  const aptOf = (id: string) => apartments.find(a => a.id === id);
  const paidByApt = useMemo(() => {
    const map = new Map<string, number>();
    payments.forEach(p => map.set(p.apartmentId, (map.get(p.apartmentId) || 0) + Number(p.amount || 0)));
    return map;
  }, [payments]);

  const selected = unit ? aptOf(unit) : undefined;
  const due = fee * months;
  const paid = selected ? (paidByApt.get(selected.id) || 0) : payments.reduce((a, p) => a + Number(p.amount || 0), 0);
  const spent = expenses.reduce((a, e) => a + Number(e.amount || 0), 0);
  const credit = selected ? Math.max(0, paid - due) : 0;
  const left = selected ? Math.max(0, due - paid) : 0;

  const rows = useMemo(() => {
    const list: Array<{ t: string; s: string; amt: number; when: string }> = [];
    const src = selected ? payments.filter(p => p.apartmentId === selected.id) : payments;
    src.slice().sort((a, b) => String(a.date || '').localeCompare(String(b.date || ''))).forEach(p => {
      const apt = aptOf(p.apartmentId);
      list.push({ t: selected ? 'دفعة' : 'شقة ' + (apt?.unitNumber || '—') + ' · ' + (apt?.residentName || ''), s: (p.method || '') + (p.receiptNumber ? ' · إيصال ' + p.receiptNumber : ''), amt: Number(p.amount || 0), when: String(p.date || '').slice(0, 10) });
    });
    if (!selected) expenses.forEach(e => list.push({ t: e.title, s: e.category || '', amt: -Number(e.amount || 0), when: String(e.date || '').slice(0, 10) }));
    return list;
  }, [payments, expenses, selected, apartments]);

  let run = 0;
  const inTotal = rows.filter(r => r.amt > 0).reduce((a, r) => a + r.amt, 0);
  const outTotal = rows.filter(r => r.amt < 0).reduce((a, r) => a - r.amt, 0);

  return <div dir="rtl" className="space-y-3 pb-24">
    <button type="button" onClick={onBack} className="flex items-center gap-1.5 text-[11.5px] font-bold text-teal-700">
      <ArrowDownLeft className="h-4 w-4 rotate-45" /> رجوع
    </button>
    <div>
      <h1 className="m-0 text-[20px] font-black text-[#0c2850]">كشف حساب {selected ? 'شقة ' + selected.unitNumber : building.name}</h1>
      <p className="m-0 mt-1 text-[11.5px] text-slate-500">{selected ? (selected.residentName || '') + ' · ' : ''}{rows.length} حركة · {months} شهر</p>
    </div>

    <section className={card + ' p-4'}>
      <div className="grid grid-cols-3 gap-2 text-center">
        <div className="rounded-xl bg-[#f8fafc] p-2.5"><b className="block text-[13px] font-black text-[#0b2850] tabular-nums">{money(selected ? due : inTotal)}</b><span className="text-[10.5px] text-slate-500">{selected ? 'المستحق' : 'داخل'}</span></div>
        <div className="rounded-xl bg-[#f8fafc] p-2.5"><b className="block text-[13px] font-black text-[#0b2850] tabular-nums">{money(selected ? paid : outTotal)}</b><span className="text-[10.5px] text-slate-500">{selected ? 'المدفوع' : 'خارج'}</span></div>
        <div className="rounded-xl bg-[#f8fafc] p-2.5"><b className="block text-[13px] font-black text-[#0b2850] tabular-nums">{money(selected ? (credit > 0 ? credit : left) : inTotal - outTotal)}</b><span className="text-[10.5px] text-slate-500">{selected ? (credit > 0 ? 'رصيد دائن' : 'متبقي') : 'الرصيد'}</span></div>
      </div>
      {selected && credit > 0 && <p className="m-0 mt-2.5 rounded-xl bg-[#f0fdfa] p-2.5 text-[11px] font-bold text-[#115e59]">الشقة دفعت أكتر من المستحق بـ {money(credit)} ج.م، والمبلغ ده رصيد دائن يترحّل للشهر الجاي.</p>}
      {!selected && <p className="m-0 mt-2.5 text-[10.5px] leading-7 text-slate-400">الرصيد = كل الدفعات − المصروفات. أرصدة الشقق وحالتها في كشف كل شقة.</p>}
    </section>

    <section className={card + ' p-4'}>
      <label className="block"><span className="mb-1.5 block text-[11.5px] font-bold text-slate-500">الكشف</span>
        <select value={unit} onChange={e => setUnit(e.target.value)} className="h-11 w-full rounded-[11px] border border-[#e2e8f0] bg-[#f8fafc] px-3 text-[13px] text-slate-900">
          <option value="">كل {building.name}</option>
          {apartments.slice().sort((a, b) => String(a.unitNumber).localeCompare(String(b.unitNumber), 'ar', { numeric: true })).map(a => <option key={a.id} value={a.id}>شقة {a.unitNumber} · {a.residentName || '—'}</option>)}
        </select>
      </label>
    </section>

    <section className={card + ' px-4 py-1'}>
      {rows.length ? rows.map((r, i) => {
        run += r.amt;
        return <div key={i} className="flex items-center gap-3 border-b border-[#f1f5f9] py-2.5 last:border-0">
          <span className={'grid h-[38px] w-[38px] shrink-0 place-items-center rounded-xl border border-white/60 ' + (r.amt >= 0 ? 'bg-[#d9f6ee] text-[#169e8d]' : 'bg-[#ffe4e8] text-[#e45b68]')}>
            {r.amt >= 0 ? <ArrowDownLeft className="h-[18px] w-[18px]" /> : <ReceiptText className="h-[18px] w-[18px]" />}
          </span>
          <span className="min-w-0 flex-1"><strong className="block truncate text-[12.5px] font-bold text-slate-800">{r.t}</strong><small className="text-[10.5px] text-slate-400">{r.when} · {r.s}</small></span>
          <span className="shrink-0 text-left"><b dir="ltr" className={'block text-[12.5px] font-black ' + (r.amt >= 0 ? 'text-teal-700' : 'text-rose-700')}>{r.amt >= 0 ? '+' : '−'}{money(Math.abs(r.amt))}</b><small dir="ltr" className="text-[9.5px] text-slate-400">{money(run)}</small></span>
        </div>;
      }) : <p className="py-6 text-center text-[12px] text-slate-400">مفيش حركات مسجلة لسه.</p>}
    </section>

    <p className="m-0 flex items-center justify-center gap-1.5 text-center text-[10.5px] leading-7 text-slate-400"><Wallet className="h-3.5 w-3.5" /> كشف حقيقي من الدفعات والمصروفات المسجلة، بدون أي أرقام محسوبة يدويًا.</p>
  </div>;
}
