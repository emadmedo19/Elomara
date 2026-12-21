import { useAndroidBackLayer } from '../hooks/useAndroidBack';
import React, { useCallback, useId, useRef } from 'react';
import type { PropertyKind } from '../types';
import { playProductId } from '../services/playPlans';
import { propertyLabels } from '../services/propertyLabels';
import { usePlayBilling } from '../hooks/usePlayBilling';
import { TourHelpButton } from './AppTour';
import { Settings, CreditCard, CalendarDays, CalendarRange, ChevronDown } from 'lucide-react';
import { useEffect, useState } from 'react';
import { supabase } from '../lib/supabase';
import { SettingsList, SettingsPage, type SettingsListItem } from './SettingsList';
import { DestructiveActionDialog } from './DestructiveActionDialog';

const subscriptionPlans = [
  { term: 'monthly', title: 'شهري', interval: 'دفعة كل شهر', icon: CalendarDays },
  { term: 'annual', title: 'سنوي', interval: 'دفعة كل سنة', icon: CalendarRange },
] as const;

type VipCode = { id: string; code: string | null; created_at: string; status: 'available' | 'paused' | 'revoked' | 'used' };
type AccountRow = { user_id: string; email: string; phone: string | null; full_name: string; role: string; approved: boolean; building_id: string | null; apartment_id: string | null; registered_at: string; disabled_at: string | null; is_self: boolean; is_platform_owner: boolean };
const accountRoleLabel: Record<string, string> = {
  building_admin: 'مدير عقار', owner: 'مالك', tenant: 'ساكن', pending: 'قيد المراجعة', super_admin: 'مدير منصة', assistant_admin: 'مساعد إدارة',
};
type VipCodeAction = 'generate' | 'pause' | 'resume' | 'delete';
const vipCodeStatus: Record<VipCode['status'], string> = {
  available: 'متاح', paused: 'موقوف', revoked: 'ملغي', used: 'مستخدم',
};

export function MoreView({ items, buildingId, propertyKind = 'building', onBack, onOpenAppSettings, onSignOut }: { items: SettingsListItem[]; buildingId?: string; propertyKind?: PropertyKind; onBack: () => void; onOpenAppSettings: () => void; onSignOut: () => void }) {
  const [showPlans, setShowPlans] = useState(false);
  const [selectedPlanId, setSelectedPlanId] = useState<string | null>(null);
  const planGroupId = useId();
  const [subscription, setSubscription] = useState<{status: string; plan?: string | null; trial_ends_at?: string | null; paid_through?: string | null; days_remaining?: number} | null>(null);
  const activeBuilding = useRef(buildingId);
  activeBuilding.current = buildingId;
  const refreshSubscription = useCallback(async () => {
    if (!buildingId) return;
    const {data,error} = await supabase.rpc('get_building_subscription', {p_building_id:buildingId});
    if (activeBuilding.current === buildingId && !error && data) setSubscription(data as typeof subscription);
  }, [buildingId]);
  const billing = usePlayBilling(buildingId, propertyKind, showPlans && subscription?.status !== 'vip', refreshSubscription);
  const [platformBuildings, setPlatformBuildings] = useState<Array<{id:string;name:string;status:string;plan?:string|null;trial_ends_at?:string|null;paid_through?:string|null}>>([]);
  useEffect(() => {
    if (!buildingId) { setSubscription(null); return; }
    let active = true;
    void supabase.rpc('get_building_subscription', {p_building_id:buildingId}).then(({data,error}) => {
      if (active && !error && data) setSubscription(data as typeof subscription);
    });
    return () => {active = false;};
  }, [buildingId]);
  const [specialCode, setSpecialCode] = useState('');
  const [promoApplied, setPromoApplied] = useState(false);
  const [vipRedeeming, setVipRedeeming] = useState(false);
  const [vipMessage, setVipMessage] = useState('');
  const applySpecialCode = async () => {
    if (!buildingId || vipRedeeming || !specialCode.trim()) return;
    setVipMessage('');
    setPromoApplied(false);
    const code = specialCode.trim();
    if (code.toLowerCase() === 'elomara50off') {
      setPromoApplied(true);
      setVipMessage('تم التعرف على كود الخصم. الخصم مبدئي لحين إتمام الدفع والتحقق من توافر العرض.');
      return;
    }
    if (!/^ELM-VIP-[A-F0-9]{24}$/i.test(code)) {
      setVipMessage('الكود غير صحيح. تأكد من كتابته وحاول مرة أخرى.');
      return;
    }
    setVipRedeeming(true);
    try {
      const { data, error } = await supabase.rpc('redeem_building_vip', {p_building_id: buildingId, p_code: code});
      if (error) throw new Error(error.message);
      if (!data?.ok) throw new Error('تعذر تفعيل الكود');
      setVipMessage(`تم تفعيل الاشتراك المجاني مدى الحياة ${propertyKind === 'compound' ? 'لهذا' : 'لهذه'} ال${propertyLabels[propertyKind]} بنجاح.`);
      setSpecialCode('');
      setSubscription(previous => previous ? {...previous,status:'vip',days_remaining:0} : {status:'vip'});
    } catch (error) { setVipMessage(error instanceof Error ? error.message : 'تعذر تفعيل الكود'); }
    finally { setVipRedeeming(false); }
  };
  const [ownerSummary, setOwnerSummary] = useState<{ buildings: number; trial: number; active: number; vip: number; codes_available: number; codes_used: number } | null>(null);
  const [ownerOpen, setOwnerOpen] = useState(false);
  const [buildingSearch, setBuildingSearch] = useState('');
  const [buildingFilter, setBuildingFilter] = useState('all');
  const [refreshingBuildings, setRefreshingBuildings] = useState(false);
  const [buildingsError, setBuildingsError] = useState('');
  const refreshBuildings = async () => {
    if (refreshingBuildings) return;
    setRefreshingBuildings(true); setBuildingsError('');
    try {
      const [{data:list,error}, {data:summary,error:summaryError}] = await Promise.all([
        supabase.rpc('get_building_subscription', {}),
        supabase.rpc('platform_subscription_admin', {p_action:'summary'}),
      ]);
      if (error) throw new Error(error.message);
      if (summaryError) throw new Error(summaryError.message);
      if (!Array.isArray(list?.buildings)) throw new Error('تعذر قراءة قائمة العمارات');
      setPlatformBuildings(list.buildings);
      if (summary) setOwnerSummary(summary as typeof ownerSummary);
    } catch (error) { setBuildingsError(error instanceof Error ? error.message : 'تعذر تحديث الاشتراكات'); }
    finally { setRefreshingBuildings(false); }
  };
  const visibleBuildings = platformBuildings.filter(b =>
    (buildingFilter === 'all' || b.status === buildingFilter) &&
    b.name.toLocaleLowerCase().includes(buildingSearch.trim().toLocaleLowerCase())
  );
  const [vipCodes, setVipCodes] = useState<VipCode[] | null>(null);
  const [loadingCodes, setLoadingCodes] = useState(false);
  const [codeToDelete, setCodeToDelete] = useState<string | null>(null);
  const [codeMessage, setCodeMessage] = useState('');
  const [ownerError, setOwnerError] = useState('');
  const [codeAction, setCodeAction] = useState<VipCodeAction | null>(null);
  const loadVipCodes = async () => {
    setLoadingCodes(true);
    setOwnerError('');
    try {
      const {data, error} = await supabase.rpc('platform_subscription_admin', {p_action: 'list'});
      if (error) throw new Error(error.message);
      if (!Array.isArray(data)) throw new Error('تعذر قراءة قائمة الأكواد');
      const codes: VipCode[] = data;
      setVipCodes(codes);
      setOwnerSummary(previous => previous && {
        ...previous,
        codes_available: codes.filter(code => code.status === 'available').length,
        codes_used: codes.filter(code => code.status === 'used').length,
      });
    } catch (error) {
      setOwnerError(error instanceof Error ? error.message : 'تعذر تحديث قائمة الأكواد');
    } finally {
      setLoadingCodes(false);
    }
  };
  useEffect(() => {
    let active = true;
    void supabase.rpc('platform_subscription_admin', { p_action: 'summary' }).then(({data,error}) => {
      if (active && !error && data && typeof data === 'object') {
        setOwnerSummary(data as typeof ownerSummary);
        void supabase.rpc('get_building_subscription', {}).then(({data:list}) => {
          if (active && Array.isArray(list?.buildings)) setPlatformBuildings(list.buildings);
        });
      }
    });
    return () => { active = false; };
  }, []);
  const changeVipCode = async (action: VipCodeAction, id?: string) => {
    if (codeAction || loadingCodes) return;
    setCodeAction(action);
    setOwnerError('');
    setCodeMessage('');
    try {
      const {data,error} = await supabase.rpc('platform_subscription_admin', {p_action: action, ...(id && {p_code_id: id})});
      if (error) throw new Error(error.message);
      if (!(action === 'generate' ? data?.code : data?.ok)) throw new Error('تعذر تنفيذ العملية');
      setCodeToDelete(null);
      setCodeMessage({ generate: 'تم إنشاء الكود', pause: 'تم إيقاف الكود', resume: 'تم إعادة تفعيل الكود', delete: 'تم حذف الكود' }[action]);
      await loadVipCodes();
    } catch (error) {
      setOwnerError(error instanceof Error ? error.message : 'تعذر تحديث الكود');
    } finally {
      setCodeAction(null);
    }
  };
  const copyVipCode = async (code: string) => {
    setOwnerError('');
    try {
      await navigator.clipboard.writeText(code);
      setCodeMessage('تم نسخ الكود');
    } catch {
      setCodeMessage('');
      setOwnerError('تعذر نسخ الكود. يمكنك تحديد النص ونسخه يدويًا.');
    }
  };
  const codesBusy = loadingCodes || codeAction !== null;
  const eligible = promoApplied;
  // Platform deletion controls. Every action asks for the exact confirmation
  // phrase the database expects, so the RPC refuses anything typed loosely.
  const [panelTab, setPanelTab] = useState<'subscriptions' | 'accounts'>('subscriptions');
  const [accounts, setAccounts] = useState<AccountRow[] | null>(null);
  const [loadingAccounts, setLoadingAccounts] = useState(false);
  const [accountsError, setAccountsError] = useState('');
  const [deleteTarget, setDeleteTarget] = useState<{kind: 'building' | 'account'; id: string; name: string} | null>(null);
  const [deleteConfirmation, setDeleteConfirmation] = useState('');
  const [deleteManagerAccount, setDeleteManagerAccount] = useState(false);
  const [deleteBusy, setDeleteBusy] = useState(false);
  const [deleteMessage, setDeleteMessage] = useState('');
  const [deleteError, setDeleteError] = useState('');
  const deletePhrase = deleteTarget
    ? (deleteTarget.kind === 'building' ? `حذف عمارة ${deleteTarget.name}` : 'حذف حساب نهائي')
    : '';
  const loadAccounts = async () => {
    setLoadingAccounts(true); setAccountsError('');
    try {
      const {data, error} = await supabase.rpc('platform_list_accounts');
      if (error) throw new Error(error.message);
      if (!Array.isArray(data)) throw new Error('تعذر قراءة قائمة الحسابات');
      setAccounts(data as AccountRow[]);
    } catch (error) {
      setAccountsError(error instanceof Error ? error.message : 'تعذر تحديث الحسابات');
    } finally { setLoadingAccounts(false); }
  };
  const openDelete = (kind: 'building' | 'account', id: string, name: string) => {
    setDeleteTarget({kind, id, name}); setDeleteConfirmation(''); setDeleteManagerAccount(false);
    setDeleteMessage(''); setDeleteError('');
  };
  const runDelete = async () => {
    if (!deleteTarget || deleteBusy || deleteConfirmation !== deletePhrase) return;
    setDeleteBusy(true); setDeleteError(''); setDeleteMessage('');
    try {
      const {data, error} = deleteTarget.kind === 'building'
        ? await supabase.rpc('platform_delete_building', {
            target_building_id: deleteTarget.id,
            confirmation: deleteConfirmation,
            delete_manager_account: deleteManagerAccount,
          })
        : await supabase.rpc('platform_delete_account', {
            target_user_id: deleteTarget.id,
            confirmation: deleteConfirmation,
          });
      if (error) throw new Error(error.message);
      const result = data as {deleted?: boolean; account_kept?: boolean} | null;
      if (!result?.deleted) throw new Error('لم يتم تأكيد الحذف من الخادم');
      setDeleteMessage(deleteTarget.kind === 'building'
        ? (result.account_kept
            ? 'تم حذف العمارة. الحساب لم يُحذف لأنه ما زال يدير عمارة أخرى.'
            : 'اتحذفت العمارة وكل بياناتها، ومش هينفع نرجّعها.')
        : 'اتحذف الحساب خلاص، ويقدر يسجل من جديد بنفس البريد.');
      setDeleteTarget(null); setDeleteConfirmation('');
      // The banner is a fixed overlay; clear it so it cannot sit over the header.
      window.setTimeout(() => setDeleteMessage(''), 6000);
      await refreshBuildings();
      if (panelTab === 'accounts') await loadAccounts();
    } catch (error) {
      setDeleteError(error instanceof Error ? error.message : 'تعذر تنفيذ الحذف');
    } finally { setDeleteBusy(false); }
  };

  const isVip = subscription?.status === 'vip';
  const propertyLabel = propertyLabels[propertyKind];
  const trialPropertyLabel = propertyKind === 'building' || propertyKind === 'village' ? `${propertyLabel} جديدة` : `${propertyLabel} جديد`;
  const plans = subscriptionPlans.map(plan => {
    const id = playProductId(propertyKind, plan.term);
    return { ...plan, id, product: billing.products.find(product => product.productId === id) };
  });
  const selectedPlan = plans.find(plan => plan.id === selectedPlanId && plan.product) ?? plans.find(plan => plan.product);
  const trialDays = Math.max(0, subscription?.days_remaining ?? 0);
  const trialProgress = Math.min(14, trialDays) / 14;
  const canPurchase = billing.ready && !billing.busy && subscription?.status !== 'active';
  const back = ownerOpen ? () => setOwnerOpen(false) : showPlans ? () => setShowPlans(false) : onBack;
  useAndroidBackLayer(ownerOpen || showPlans, back);
  return <SettingsPage tourTarget="more-page" title={ownerOpen ? "إدارة اشتراكات المنصة" : showPlans ? "الاشتراك والباقات" : "المزيد"} onBack={back} subpage={ownerOpen || showPlans}>{!ownerOpen && !showPlans && <div className="px-4 pb-3"><TourHelpButton /></div>}{!ownerOpen && !showPlans && <div className="space-y-4">
    {[
      { title: 'الحسابات والتقارير', ids: ['exceptional','reports','fund','statements'] },
      { title: 'خدمات السكان', ids: ['services','polls','maintenance','bookings','announcements','building'] },
      { title: 'أدوات مساعدة', ids: ['chat','studio'] },
      { title: `إدارة ال${propertyLabel}`, ids: ['buildings','building-settings'] },
    ].map(group => { const rows = items.filter(item => group.ids.includes(item.id)); return rows.length ? <section key={group.title}><h2 className="px-4 py-2 text-sm font-bold text-slate-600">{group.title}</h2><SettingsList items={rows}/></section> : null; })}
    <section><h2 className="px-4 py-2 text-sm font-bold text-slate-600">الإعدادات والحساب</h2><SettingsList items={[
      ...items.filter(item => !['exceptional','reports','services','polls','maintenance','bookings','announcements','building','chat','studio','buildings','building-settings'].includes(item.id)),
      ...(ownerSummary ? [{ id: 'platform-subscriptions', label: 'إدارة اشتراكات المنصة', icon: CreditCard, onClick: () => { setShowPlans(false); setOwnerOpen(true); setCodeToDelete(null); if (!codesBusy) void loadVipCodes(); } }] : []),
      ...(buildingId ? [{ id: 'subscription', label: 'الاشتراك والباقات', icon: CreditCard, onClick: () => { setOwnerOpen(false); setSelectedPlanId(null); setShowPlans(true); } }] : []),
      { id: 'app-settings', label: 'إعدادات التطبيق والحساب', icon: Settings, onClick: onOpenAppSettings },
    ]}/></section>
  </div>}{ownerSummary && ownerOpen && <section dir="rtl" className="mx-4 my-4 mb-28 rounded-2xl border border-slate-200 p-4 pb-10 space-y-3 scroll-mt-24">
    <h3 className="text-lg font-bold">إدارة اشتراكات المنصة</h3>
    <p className="text-sm">العمارات: {ownerSummary.buildings} · تجريبي: {ownerSummary.trial} · نشط: {ownerSummary.active} · مجاني VIP: {ownerSummary.vip}</p>
    <p className="text-sm">أكواد متاحة: {ownerSummary.codes_available} · مستخدمة: {ownerSummary.codes_used}</p>
    <section className="space-y-2" aria-label="أكواد اشتراك VIP">
      <h4 className="font-semibold">أكواد اشتراك VIP</h4>
      <div className="flex flex-wrap gap-2">
        <button type="button" disabled={codesBusy} onClick={() => void changeVipCode('generate')} className="rounded-xl bg-slate-900 px-3 py-2 text-sm text-white disabled:opacity-50">{codeAction === 'generate' ? 'جارٍ الإنشاء...' : 'إنشاء كود VIP مجاني'}</button>
        <button type="button" disabled={codesBusy} onClick={() => void loadVipCodes()} className="rounded-xl border border-slate-300 px-3 py-2 text-sm disabled:opacity-50">تحديث الأكواد</button>
      </div>
      {codeMessage && <p role="status" className="text-sm">{codeMessage}</p>}
      {ownerError && <p role="alert" className="text-sm text-red-600">{ownerError}</p>}
      {loadingCodes && <p role="status" className="text-sm text-slate-500">جارٍ تحميل الأكواد...</p>}
      {vipCodes?.length === 0 && !loadingCodes && <p className="text-sm text-slate-500">مفيش أكواد اشتراك VIP لعرضها.</p>}
      {vipCodes?.map(item => <div key={item.id} className="space-y-2 rounded-xl border border-slate-200 p-3 text-sm">
        <div className="flex flex-wrap items-center justify-between gap-1">
          <span className="font-semibold">{vipCodeStatus[item.status]}</span>
          <span className="text-slate-500">{new Date(item.created_at).toLocaleString('ar-EG')}</span>
        </div>
        {item.code ? <code dir="ltr" className="block select-all break-all">{item.code}</code>
          : <p className="text-slate-500">المرجع <bdi>{item.id.slice(0, 8)}</bdi>{item.status !== 'used' && ' · نص الكود غير محفوظ'}</p>}
        <div className="flex flex-wrap gap-2">
          {item.code && <button type="button" disabled={codesBusy} onClick={() => void copyVipCode(item.code!)} className="rounded-lg border border-slate-300 px-3 py-2 disabled:opacity-50">نسخ</button>}
          {(item.status === 'available' || item.status === 'paused') && <button type="button" disabled={codesBusy} onClick={() => void changeVipCode(item.status === 'available' ? 'pause' : 'resume', item.id)} className="rounded-lg border border-slate-300 px-3 py-2 disabled:opacity-50">{item.status === 'available' ? 'إيقاف' : 'إعادة تفعيل'}</button>}
          {item.status !== 'used' && codeToDelete !== item.id && <button type="button" disabled={codesBusy} onClick={() => setCodeToDelete(item.id)} className="rounded-lg border border-red-200 px-3 py-2 text-red-700 disabled:opacity-50">حذف</button>}
        </div>
        {item.status !== 'used' && codeToDelete === item.id && <div className="space-y-2">
          <p>حذف الكود؟ بعد الحذف مش هيكون ممكن استخدامه.</p>
          <div className="flex flex-wrap gap-2">
            <button type="button" disabled={codesBusy} onClick={() => void changeVipCode('delete', item.id)} className="rounded-lg bg-red-700 px-3 py-2 text-white disabled:opacity-50">تأكيد الحذف</button>
            <button type="button" disabled={codesBusy} onClick={() => setCodeToDelete(null)} className="rounded-lg border border-slate-300 px-3 py-2 disabled:opacity-50">رجوع</button>
          </div>
        </div>}
      </div>)}
    </section>
    <div className="flex gap-2" role="tablist" aria-label="إدارة المنصة">
      <button type="button" role="tab" aria-selected={panelTab === 'subscriptions'} onClick={() => setPanelTab('subscriptions')} className={`flex-1 rounded-xl border px-3 py-2 text-sm font-semibold ${panelTab === 'subscriptions' ? 'border-slate-900 bg-slate-900 text-white' : 'border-slate-300'}`}>اشتراكات العقارات</button>
      <button type="button" role="tab" aria-selected={panelTab === 'accounts'} onClick={() => { setPanelTab('accounts'); if (!accounts && !loadingAccounts) void loadAccounts(); }} className={`flex-1 rounded-xl border px-3 py-2 text-sm font-semibold ${panelTab === 'accounts' ? 'border-slate-900 bg-slate-900 text-white' : 'border-slate-300'}`}>اشتراكات السكان</button>
    </div>
    {panelTab === 'subscriptions' && <div className="space-y-2">
      <div className="flex items-center justify-between gap-2">
        <h4 className="font-semibold">اشتراكات العقارات</h4>
        <button type="button" disabled={refreshingBuildings} onClick={() => void refreshBuildings()} className="rounded-lg border border-slate-300 px-3 py-2 text-xs disabled:opacity-50">{refreshingBuildings ? 'جارٍ التحديث...' : 'تحديث البيانات'}</button>
      </div>
      <input aria-label="البحث عن عقار" value={buildingSearch} onChange={event => setBuildingSearch(event.target.value)} placeholder="ابحث باسم العقار" className="w-full rounded-xl border border-slate-300 p-3 text-sm" />
      <select aria-label="تصفية حسب حالة الاشتراك" value={buildingFilter} onChange={event => setBuildingFilter(event.target.value)} className="w-full rounded-xl border border-slate-300 p-3 text-sm">
        <option value="all">جميع الاشتراكات</option>
        <option value="trial">تجريبي</option>
        <option value="active">نشط</option>
        <option value="vip">مجاني</option>
        <option value="expired">منتهي</option>
      </select>
      <p className="text-xs text-slate-500">النتائج: {visibleBuildings.length} من {platformBuildings.length}</p>
      {buildingsError && <p role="alert" className="text-sm text-red-600">{buildingsError}</p>}
      {visibleBuildings.length === 0 && <p className="text-sm text-slate-500">لا توجد عمارات مطابقة للبحث.</p>}
      {visibleBuildings.map(b => <div key={b.id} className="rounded-xl border border-slate-200 p-3 text-sm">
        <div className="font-semibold">{b.name}</div>
        <div>الحالة: {b.status === 'vip' ? 'مجاني' : b.status === 'active' ? 'نشط' : b.status === 'trial' ? 'تجريبي' : 'منتهي'} · الباقة: {b.plan === 'monthly' ? 'شهري' : b.plan === 'annual' ? 'سنوي' : '—'}</div>
        {b.status === 'trial' && b.trial_ends_at && <div>نهاية التجربة: {new Date(b.trial_ends_at).toLocaleDateString('ar-EG')}</div>}
        {b.paid_through && <div>الاشتراك صالح حتى: {new Date(b.paid_through).toLocaleDateString('ar-EG')}</div>}
        <div className="mt-2 flex justify-end">
          <button type="button" onClick={() => openDelete('building', b.id, b.name)} className="rounded-lg border border-red-200 px-3 py-2 text-xs font-semibold text-red-700">حذف العقار</button>
        </div>
      </div>)}
    </div>}
    {panelTab === 'accounts' && <div className="space-y-2">
      <div className="flex items-center justify-between gap-2">
        <h4 className="font-semibold">اشتراكات السكان</h4>
        <button type="button" disabled={loadingAccounts} onClick={() => void loadAccounts()} className="rounded-lg border border-slate-300 px-3 py-2 text-xs disabled:opacity-50">{loadingAccounts ? 'جارٍ التحديث...' : 'تحديث الحسابات'}</button>
      </div>
      <p className="text-xs text-slate-500">حذف الحساب بيمسح هويته من المنصة، فيقدر يسجل تاني بنفس البريد. القيود المالية بتفضل في سجل العقار.</p>
      {accountsError && <p role="alert" className="text-sm text-red-600">{accountsError}</p>}
      {loadingAccounts && !accounts && <p role="status" className="text-sm text-slate-500">جارٍ تحميل الحسابات...</p>}
      {accounts?.length === 0 && !loadingAccounts && <p className="text-sm text-slate-500">لا توجد حسابات لعرضها.</p>}
      {accounts?.map(row => <div key={row.user_id} className="rounded-xl border border-slate-200 p-3 text-sm">
        <div className="font-semibold">{row.full_name || row.email}</div>
        <div className="text-slate-600" dir="ltr">{row.email}</div>
        <div>الصفة: {accountRoleLabel[row.role] || row.role}{row.is_platform_owner ? ' · مدير منصة' : ['building_admin','assistant_admin'].includes(row.role) ? ' · حساب إدارة مش ساكن' : ''}{row.approved ? '' : ' · غير معتمد'}{row.disabled_at ? ' · موقوف' : ''}</div>
        <div className="text-xs text-slate-500">سُجّل: {new Date(row.registered_at).toLocaleDateString('ar-EG')}</div>
        {!row.is_self && !row.is_platform_owner && <div className="mt-2 flex justify-end">
          <button type="button" onClick={() => openDelete('account', row.user_id, row.full_name || row.email)} className="rounded-lg border border-red-200 px-3 py-2 text-xs font-semibold text-red-700">حذف الحساب</button>
        </div>}
      </div>)}
    </div>}
    {deleteMessage && <div role="status" className="fixed inset-x-3 top-3 z-[90] rounded-xl bg-emerald-700 px-3 py-2 text-sm text-white shadow-lg">{deleteMessage}</div>}
    {deleteTarget && <DestructiveActionDialog
      title={deleteTarget.kind === 'building' ? `حذف عقار «${deleteTarget.name}» نهائي؟` : `حذف حساب «${deleteTarget.name}» نهائي؟`}
      busy={deleteBusy}
      onClose={() => { setDeleteTarget(null); setDeleteConfirmation(''); setDeleteError(''); }}
    >
      <div className="space-y-3 text-sm">
        <p>{deleteTarget.kind === 'building'
          ? 'هيتشال العقار وكل بياناته: الشقق، المدفوعات، المصروفات، الإعلانات والبلاغات. الأعضاء هيتفك ربطهم من العقار وحساباتهم تفضل. مفيش رجوع بعد التأكيد.'
          : 'هيتشال حساب الشخص من المنصة وكل جلساته، ويقدر يسجل تاني بنفس البريد. القيود المالية القديمة تفضل باسم العقار. مفيش رجوع بعد التأكيد.'}</p>
        {deleteTarget.kind === 'building' && <label className="flex items-center gap-2">
          <input type="checkbox" checked={deleteManagerAccount} onChange={event => setDeleteManagerAccount(event.target.checked)} />
          <span>احذف حساب مدير العقار كمان (لو مش بيدير عقار تاني)</span>
        </label>}
        <label className="block">للتأكيد اكتب: <strong>{deletePhrase}</strong>
          <input aria-label="تأكيد الحذف" autoComplete="off" disabled={deleteBusy} value={deleteConfirmation} onChange={event => setDeleteConfirmation(event.target.value)} className="mt-2 w-full rounded-xl border border-red-200 bg-white p-3" />
        </label>
        {deleteError && <p role="alert" className="rounded-xl bg-red-50 p-2 text-red-700">{deleteError}</p>}
        <div className="flex flex-wrap gap-2">
          <button type="button" disabled={deleteBusy || deleteConfirmation !== deletePhrase} onClick={() => void runDelete()} className="rounded-lg bg-red-700 px-3 py-2 font-semibold text-white disabled:opacity-40">{deleteBusy ? 'جارٍ الحذف...' : 'تأكيد الحذف النهائي'}</button>
          <button type="button" disabled={deleteBusy} onClick={() => window.history.back()} className="rounded-lg border border-slate-300 bg-white px-3 py-2">رجوع</button>
        </div>
      </div>
    </DestructiveActionDialog>}
  </section>}{showPlans && <section dir="rtl" className="mx-4 my-4 space-y-4">
    {!isVip && <fieldset className="min-w-0 space-y-3">
      <legend className="mb-2 text-lg font-bold">باقات ال{propertyLabel}</legend>
      <div className="grid grid-cols-2 gap-2 sm:gap-3">
        {plans.map(({ id, title, interval, icon: Icon, product }) => (
          <label key={id} className="relative min-w-0">
            <input type="radio" name={planGroupId} checked={selectedPlan?.id === id} disabled={!product}
              onChange={() => setSelectedPlanId(id)} className="peer sr-only" />
            <span className="flex h-full min-h-32 flex-col gap-2 rounded-2xl border border-slate-200 bg-white p-3 text-slate-900 shadow-sm transition duration-200 peer-enabled:cursor-pointer peer-checked:-translate-y-0.5 peer-checked:border-sky-600 peer-checked:bg-sky-50 peer-checked:shadow-md peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-sky-600 motion-reduce:transform-none motion-reduce:transition-none">
              <span className="flex items-center gap-2 font-bold"><Icon size={18} aria-hidden="true" className="shrink-0 text-sky-700" />{title}</span>
              <span className="break-words text-sm font-extrabold tabular-nums sm:text-lg">{product?.price || 'السعر متاح عبر Google Play'}</span>
              <span className="mt-auto text-xs text-slate-600">{interval} لكل {propertyLabel}</span>
            </span>
          </label>
        ))}
      </div>
      {selectedPlan?.product && <button type="button" disabled={!canPurchase}
        onClick={() => selectedPlan.product && void billing.purchase(selectedPlan.product)}
        className="min-h-11 w-full rounded-xl bg-slate-900 px-4 py-2.5 font-bold text-white transition-transform enabled:active:scale-[.98] disabled:opacity-50 motion-reduce:transform-none motion-reduce:transition-none">
        {selectedPlan.term === 'monthly' ? 'اشتراك شهري' : 'اشتراك سنوي'}
      </button>}
    </fieldset>}
    {buildingId && subscription && <div className="rounded-2xl border border-sky-100 bg-sky-50 p-3 text-sm text-slate-900">
      <p className="font-semibold">حالة الاشتراك: {subscription.status === 'vip' ? 'VIP مجاني مدى الحياة' : subscription.status === 'active' ? 'نشط' : subscription.status === 'trial' ? 'تجريبي' : 'منتهي'}</p>
      {subscription.status === 'trial' && <p>متبقي من التجربة: {subscription.days_remaining ?? 0} يوم · تنتهي {subscription.trial_ends_at ? new Date(subscription.trial_ends_at).toLocaleDateString('ar-EG') : '—'}</p>}
      {subscription.status === 'trial' && <div role="progressbar" aria-label="المتبقي من الفترة التجريبية" aria-valuemin={0} aria-valuemax={14} aria-valuenow={Math.min(trialDays, 14)}
        className="mt-2 h-1.5 overflow-hidden rounded-full bg-sky-100">
        <div className="h-full origin-right rounded-full bg-sky-600 transition-transform motion-reduce:transition-none" style={{ transform: `scaleX(${trialProgress})` }} />
      </div>}
      {subscription.status !== 'vip' && subscription.paid_through && <p>الاشتراك صالح حتى: {new Date(subscription.paid_through).toLocaleDateString('ar-EG')}</p>}
      {subscription.status === 'expired' && <p>لم يتم تقييد استخدام ال{propertyLabel}؛ الدفع الإلكتروني قيد التجهيز.</p>}
    </div>}
    {isVip ? <div role="status" className="rounded-xl border border-emerald-200 bg-emerald-50 p-4 text-emerald-900">
      <p className="font-bold">اشتراك VIP مجاني مدى الحياة</p>
      <p className="mt-2 text-sm">تم تفعيل الاشتراك المجاني الدائم لهذا العقار. لن يُطلب منك اشتراك شهري أو سنوي أو تجديد.</p>
      {subscription?.paid_through && <button type="button" onClick={() => void billing.manage()} className="mt-3 rounded-lg border border-emerald-300 px-3 py-2 text-sm">إدارة اشتراك Google Play السابق</button>}
    </div> : <>
    <p className="text-sm text-slate-500">14 يوم تجربة مجانية لكل {trialPropertyLabel}. السكان يستخدمون التطبيق مجانًا.</p>
    {billing.ready && <div className="grid grid-cols-2 gap-2 text-sm"><button disabled={billing.busy} onClick={() => void billing.restore()} className="rounded-lg border border-slate-300 px-3 py-2">استعادة المشتريات</button><button onClick={() => void billing.manage()} className="rounded-lg border border-slate-300 px-3 py-2">إدارة أو إلغاء الاشتراك</button></div>}
    {billing.loading && <p role="status" className="text-sm">جارٍ تحميل أسعار Google Play...</p>}
    {billing.products.length < 2 && <button type="button" disabled={billing.loading || billing.busy} onClick={billing.reload} className="rounded-lg border border-slate-300 px-3 py-2 disabled:opacity-50">إعادة تحميل الباقات</button>}
    {billing.message && <p role="status" className="text-sm">{billing.message}</p>}
    {buildingId && <details className="group rounded-xl border border-slate-200 p-3">
      <summary className="flex min-h-8 cursor-pointer list-none items-center justify-between gap-2 text-sm font-medium [&::-webkit-details-marker]:hidden">
        كود خاص أو كود خصم <ChevronDown size={16} aria-hidden="true" className="transition-transform group-open:rotate-180 motion-reduce:transition-none" />
      </summary>
      <div className="mt-2 space-y-2">
      <label className="sr-only" htmlFor="subscription-special-code">كود خاص أو كود خصم</label>
      <input id="subscription-special-code" dir="ltr" value={specialCode} onChange={event => { setSpecialCode(event.target.value); setPromoApplied(false); setVipMessage(''); }} placeholder="أدخل الكود هنا" autoComplete="off" className="w-full rounded-xl border border-slate-300 p-3" />
      <button type="button" disabled={!specialCode.trim() || vipRedeeming} onClick={() => void applySpecialCode()} className="rounded-xl bg-slate-900 px-4 py-3 text-white disabled:opacity-50">{vipRedeeming ? 'جارٍ التحقق...' : 'تطبيق الكود'}</button>
      {vipMessage && <p role="status" className="text-sm">{vipMessage}</p>}
      {eligible && <p className="text-sm text-emerald-700">عرض المؤسسين لأول 10 عمارات محفوظ. لا يُطبق أي خصم إلا إذا كان مُعدًا ومتحققًا منه عبر Google Play؛ الشراء الحالي بالسعر الظاهر من المتجر.</p>}
      </div>
    </details>}
    <p className="text-sm text-slate-500">الاشتراك للعقار بالكامل بواسطة مدير العقار فقط. يتجدد تلقائيًا حتى إلغائه من Google Play. لا توجد قيود دفع على استخدام التطبيق.</p>
    </>}
  </section>}</SettingsPage>;
}
