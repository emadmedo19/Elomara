import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Wallet, Plus, Check, X, ArrowDownLeft, ReceiptText } from 'lucide-react';
import type { Building } from '../types';
import { supabase } from '../lib/supabase';

type Row = { id: string; kind: 'in' | 'out'; amount: number; entry_date: string; note: string | null; purpose: string | null; recipient: string | null; approved_by: string | null };

const money = (n: number) => Number(n || 0).toLocaleString('en-US', { maximumFractionDigits: 2 });
const today = () => new Date().toISOString().slice(0, 10);
const arDate = (iso: string) => { const d = new Date(iso + 'T00:00:00'); return isNaN(d.getTime()) ? iso : d.getDate() + ' ' + ['يناير','فبراير','مارس','أبريل','مايو','يونيو','يوليو','أغسطس','سبتمبر','أكتوبر','نوفمبر','ديسمبر'][d.getMonth()] + ' ' + d.getFullYear(); };

const card = 'rounded-[20px] border border-[#dfe9f5] bg-white shadow-[0_3px_12px_#12345a06]';
const label = 'block text-[11.5px] font-bold text-slate-500 mb-1.5';
const field = 'w-full rounded-xl border border-[#e2e8f0] bg-[#f8fafc] px-3 py-2.5 text-[13px] text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-teal-500';

export function FundView({ building, onBack }: { building: Building; onBack: () => void }) {
  const opening = Number(building.reserveFund || 0);
  const [rows, setRows] = useState<Row[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [sheet, setSheet] = useState<'' | 'in' | 'out'>('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [amount, setAmount] = useState('');
  const [date, setDate] = useState(today());
  const [note, setNote] = useState('');
  const [to, setTo] = useState('');
  const [by, setBy] = useState('');

  const load = useCallback(async () => {
    const { data, error: failure } = await supabase
      .from('reserve_fund_entries')
      .select('id,kind,amount,entry_date,note,purpose,recipient,approved_by')
      .eq('building_id', building.id)
      .order('entry_date', { ascending: false })
      .order('created_at', { ascending: false });
    if (failure) { setLoadError('تعذر تحميل حركات الصندوق. اسحب لتحديث الصفحة أو أعد المحاولة.'); setRows([]); }
    else { setLoadError(''); setRows((data || []) as Row[]); }
    setLoading(false);
  }, [building.id]);

  useEffect(() => { void load(); }, [load]);

  const inn = useMemo(() => rows.filter(r => r.kind === 'in').reduce((a, r) => a + Number(r.amount || 0), 0), [rows]);
  const out = useMemo(() => rows.filter(r => r.kind === 'out').reduce((a, r) => a + Number(r.amount || 0), 0), [rows]);
  const balance = opening + inn - out;

  const open = (kind: 'in' | 'out') => { setSheet(kind); setError(''); setAmount(''); setDate(today()); setNote(''); setTo(''); setBy(''); };

  const submit = async () => {
    const value = Number(String(amount).replace(/[^\d.]/g, ''));
    if (!(value > 0)) { setError('اكتب مبلغ أكبر من صفر'); return; }
    if (sheet === 'out' && value > balance) { setError('المبلغ أكبر من رصيد الصندوق (' + money(balance) + ' ج.م)'); return; }
    if (sheet === 'out' && (!note.trim() || !to.trim() || !by.trim())) { setError('اكتب الغرض والمستلم واللي اعتمد الصرف'); return; }
    setBusy(true); setError('');
    const { error: failure } = await supabase.rpc('add_reserve_fund_entry', {
      p_building_id: building.id,
      p_kind: sheet === 'out' ? 'out' : 'in',
      p_amount: value,
      p_purpose: note.trim() || null,
      p_recipient: to.trim() || null,
      p_approved_by: by.trim() || null,
      p_note: note.trim() || null,
      p_entry_date: date || today(),
    });
    setBusy(false);
    if (failure) { setError(failure.message || 'تعذر حفظ الحركة. أعد المحاولة.'); return; }
    setSheet('');
    await load();
  };

  return <div dir="rtl" className="space-y-3 pb-24">
    <button type="button" onClick={onBack} className="flex items-center gap-1.5 text-[11.5px] font-bold text-teal-700">
      <ArrowDownLeft className="h-4 w-4 rotate-45" /> رجوع
    </button>

    <div>
      <h1 className="m-0 text-[20px] font-black text-[#0c2850]">صندوق الطوارئ</h1>
      <p className="m-0 mt-1 text-[11.5px] text-slate-500">منفصل عن الخزينة · {rows.length + (opening > 0 ? 1 : 0)} حركة</p>
    </div>

    <section className="rounded-[19px] border border-[#efdfc6] bg-[linear-gradient(135deg,#fff,#fff8ed)] p-4 shadow-[0_3px_10px_#14355206]">
      <div className="flex items-center justify-between gap-2 text-[11px] font-bold text-[#1c3b63]">
        <span>رصيد الصندوق</span>
        <span className="rounded-xl bg-[#fff0cf] p-1.5 text-[#c08213]"><Wallet className="h-[19px] w-[19px]" /></span>
      </div>
      <strong className="mt-3 block text-[30px] font-black leading-tight text-[#0b2850] tabular-nums">{money(balance)} <small className="text-[12px] font-semibold">ج.م</small></strong>
      <p className="m-0 mt-1.5 text-[11px] text-[#61768c]">مش داخل الخزينة ومش محسوب في أي رقم من أرقامها</p>
    </section>

    <div className="flex gap-2">
      <button type="button" onClick={() => open('in')} className="flex min-h-12 flex-1 items-center justify-center gap-1.5 rounded-xl bg-teal-700 p-3 text-[13px] font-bold text-white">
        <Plus className="h-4 w-4" /> وارد للصندوق
      </button>
      <button type="button" onClick={() => open('out')} className="min-h-12 flex-[0_0_45%] rounded-xl border border-slate-300 p-3 text-[13px] font-bold text-slate-700">اذن صرف</button>
    </div>

    <section className={card + ' p-4'}>
      <div className="grid grid-cols-3 gap-2 text-center">
        <div className="rounded-xl bg-[#f8fafc] p-2.5"><b className="block text-[13px] font-black text-[#0b2850] tabular-nums">{money(opening + inn)}</b><span className="text-[10.5px] text-slate-500">وارد</span></div>
        <div className="rounded-xl bg-[#f8fafc] p-2.5"><b className="block text-[13px] font-black text-[#0b2850] tabular-nums">{money(out)}</b><span className="text-[10.5px] text-slate-500">صادر</span></div>
        <div className="rounded-xl bg-[#f8fafc] p-2.5"><b className="block text-[13px] font-black text-[#0b2850] tabular-nums">{money(balance)}</b><span className="text-[10.5px] text-slate-500">الرصيد</span></div>
      </div>
      <p className="m-0 mt-2.5 text-[10.5px] leading-7 text-slate-400">المصروفات العادية بتتسجل من الخزينة زي ما هي. الصندوق بيتصرف منه باذن صرف بس، وكل حركة بتفضل في سجله.</p>
    </section>

    {loadError && <p className="m-0 rounded-xl bg-rose-50 p-3 text-[11.5px] font-bold text-rose-700">{loadError}</p>}

    <section className={card + ' px-4 py-1'}>
      {opening > 0 && <div className="flex items-center gap-3 border-b border-[#f1f5f9] py-2.5 last:border-0">
        <span className="grid h-[38px] w-[38px] shrink-0 place-items-center rounded-xl border border-white/60 bg-[#efe7fb] text-[#7c5bd5]"><Wallet className="h-[18px] w-[18px]" /></span>
        <span className="min-w-0 flex-1"><strong className="block truncate text-[12.5px] font-bold text-slate-800">رصيد افتتاحي</strong><small className="text-[10.5px] text-slate-400">مسجّل مع بيانات العقار</small></span>
        <span className="shrink-0 text-left"><b dir="ltr" className="block text-[12.5px] font-black text-teal-700">+{money(opening)}</b><small className="text-[9.5px] text-slate-400">وارد</small></span>
      </div>}
      {rows.map(e => <div key={e.id} className="flex items-center gap-3 border-b border-[#f1f5f9] py-2.5 last:border-0">
        <span className={'grid h-[38px] w-[38px] shrink-0 place-items-center rounded-xl border border-white/60 ' + (e.kind === 'in' ? 'bg-[#d9f6ee] text-[#169e8d]' : 'bg-[#ffe4e8] text-[#e45b68]')}>
          {e.kind === 'in' ? <ArrowDownLeft className="h-[18px] w-[18px]" /> : <ReceiptText className="h-[18px] w-[18px]" />}
        </span>
        <span className="min-w-0 flex-1">
          <strong className="block truncate text-[12.5px] font-bold text-slate-800">{e.purpose || e.note || (e.kind === 'in' ? 'وارد للصندوق' : 'اذن صرف')}</strong>
          <small className="text-[10.5px] text-slate-400">{arDate(e.entry_date)}{e.kind === 'out' ? ' · المستلم: ' + (e.recipient || '—') + ' · باعتماد: ' + (e.approved_by || '—') : ''}</small>
        </span>
        <span className="shrink-0 text-left"><b dir="ltr" className={'block text-[12.5px] font-black ' + (e.kind === 'in' ? 'text-teal-700' : 'text-rose-700')}>{e.kind === 'in' ? '+' : '−'}{money(Number(e.amount))}</b><small className="text-[9.5px] text-slate-400">{e.kind === 'in' ? 'وارد' : 'صادر'}</small></span>
      </div>)}
      {!rows.length && opening === 0 && !loading && <p className="py-6 text-center text-[12px] text-slate-400">الصندوق فاضي. سجّل رصيده الافتتاحي أو أول وارد.</p>}
      {loading && <p className="py-6 text-center text-[12px] text-slate-400">جارٍ تحميل حركات الصندوق...</p>}
    </section>

    <p className="m-0 text-center text-[10.5px] leading-7 text-slate-400">حركات الصندوق محفوظة على السيرفر وبتفضل بعد أي إعادة تثبيت. الرصيد الافتتاحي مقروء من بيانات العقار.</p>

    {sheet && <div className="fixed inset-0 z-[80] flex items-end justify-center bg-[#0f2537]/70 p-3">
      <div className="w-full max-w-md rounded-2xl bg-white p-4">
        <div className="flex items-center justify-between">
          <h3 className="m-0 text-[16px] font-bold text-[#0c2850]">{sheet === 'in' ? 'وارد للصندوق' : 'اذن صرف من الصندوق'}</h3>
          <button type="button" onClick={() => setSheet('')} className="grid h-9 w-9 place-items-center rounded-xl bg-slate-100"><X className="h-4 w-4" /></button>
        </div>
        <p className="m-0 mt-1.5 text-[11.5px] text-slate-500">{sheet === 'in' ? 'الرصيد الحالي ' : 'المتاح في الصندوق '}{money(balance)} ج.م</p>
        <div className="mt-3 space-y-2.5">
          <div><label className={label}>المبلغ (ج.م)</label><input className={field} inputMode="decimal" value={amount} onChange={e => setAmount(e.target.value)} placeholder="0" /></div>
          <div><label className={label}>التاريخ</label><input className={field} type="date" value={date} onChange={e => setDate(e.target.value)} /></div>
          <div><label className={label}>{sheet === 'in' ? 'البيان' : 'الغرض / البيان'}</label><input className={field} value={note} onChange={e => setNote(e.target.value)} placeholder={sheet === 'in' ? 'مثال: مبلغ مرحّل من السنة اللي فاتت' : 'مثال: إصلاح مضخة المياه'} /></div>
          {sheet === 'out' && <>
            <div><label className={label}>المستلم</label><input className={field} value={to} onChange={e => setTo(e.target.value)} placeholder="اسم اللي استلم" /></div>
            <div><label className={label}>باعتماد</label><input className={field} value={by} onChange={e => setBy(e.target.value)} placeholder="اسم اللي اعتمد الصرف" /></div>
          </>}
        </div>
        {error && <p className="mt-2 rounded-xl bg-rose-50 px-3 py-2 text-[11.5px] font-bold text-rose-700">{error}</p>}
        <button type="button" onClick={() => void submit()} disabled={busy} className="mt-3 flex min-h-12 w-full items-center justify-center gap-1.5 rounded-xl bg-teal-700 p-3 text-[13px] font-bold text-white disabled:opacity-60">
          <Check className="h-4 w-4" /> {busy ? 'جارٍ الحفظ...' : sheet === 'in' ? 'سجّل الوارد' : 'اعتمد الصرف'}
        </button>
      </div>
    </div>}
  </div>;
}
