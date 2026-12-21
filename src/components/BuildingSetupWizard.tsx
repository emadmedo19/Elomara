import { useAndroidBackLayer } from '../hooks/useAndroidBack';
import React, {useEffect, useRef, useState} from 'react';
import {X} from 'lucide-react';
import type {PropertyKind} from '../types';
import {useAuth} from '../context/AuthContext';
import {supabase} from "../lib/supabase";
import {completeNeonBuildingSetup} from '../lib/neon';
import {currentCollectionMonth,historicalDueMonths} from '../services/historicalCollections';

type PayState='full'|'part'|'none';
type UnitDraft={unitNumber:string;residentName:string;residentPhone?:string;monthlyPaid:string;exceptionalPaid:string;monthState?:PayState;exState?:PayState};
const PAY_LABEL:Record<PayState,string>={full:'كامل',part:'جزء',none:'لم يدفع'};
type EditPayload={name:string;propertyKind:PropertyKind;address:string;totalFloors:number;totalUnits:number;monthlyTarget:number;applyMonthlyFeeToAll:boolean;managers:Array<{name:string;phone:string}>;residents:Array<{unitNumber:string;name:string;phone:string}>};
type Props={buildingId?:string;editMode?:boolean;currentBalance?:number;onSaveEdit?:(payload:EditPayload)=>Promise<void>;onReloadBalances?:()=>void;onOpenFinancials?:()=>void;onGuidedSetup?:()=>void;onDone:()=>void;onCancel:()=>void};
const money=(value:number)=>value.toLocaleString('en-US',{maximumFractionDigits:2});
const validMoney=(value:string)=>/^\d+(\.\d{1,2})?$/.test(value)&&Number(value)<=9999999999.99;
const sum=(units:UnitDraft[],key:'monthlyPaid'|'exceptionalPaid')=>units.reduce((n,u)=>n+Math.round(Number(u[key]||0)*100),0)/100;
const field='min-h-12 w-full rounded-xl border border-slate-300 bg-white p-3 text-sm text-slate-900';
export function BuildingSetupWizard({buildingId,editMode,currentBalance,onSaveEdit,onReloadBalances,onOpenFinancials,onGuidedSetup,onDone,onCancel}:Props){
 const {user,refreshProfile,holdMembership}=useAuth();
 const activeUser=useRef(user?.id);activeUser.current=user?.id;
 const [mode,setMode]=useState<'new'|'transfer'|null>(editMode?'new':null);
 const [step,setStep]=useState(0);const [unitPage,setUnitPage]=useState(0);
 const [name,setName]=useState('');const [address,setAddress]=useState('');
 const [propertyKind,setPropertyKind]=useState<PropertyKind>('building');
 const unitLabel=propertyKind==='village'?'فيلا':propertyKind==='compound'?'وحدة':'شقة';
 const unitPlural=propertyKind==='village'?'فيلات':propertyKind==='compound'?'وحدات':'شقق';
 const [count,setCount]=useState('');const [floors,setFloors]=useState('');const [fee,setFee]=useState('');
 const [start,setStart]=useState(currentCollectionMonth());const [end,setEnd]=useState(currentCollectionMonth());
 const [managers,setManagers]=useState<Array<{name:string;phone:string}>>([{name:'',phone:''},{name:'',phone:''},{name:'',phone:''}]);
 const setManager=(i:number,key:'name'|'phone',value:string)=>{setManagers(rows=>rows.map((row,k)=>k===i?{...row,[key]:value}:row));setConfirmed(false);};
 const [units,setUnits]=useState<UnitDraft[]>([]);
 const [hasExceptional,setHasExceptional]=useState(false);const [applyFeeAll,setApplyFeeAll]=useState(false);const [title,setTitle]=useState('');const [perUnit,setPerUnit]=useState('');const [exSplit,setExSplit]=useState<'per'|'total'>('per');const [exTotal,setExTotal]=useState('');
 const exOn=!!title.trim()||Number(perUnit||0)>0||Number(exTotal||0)>0;
 const [cash,setCash]=useState('');const [reserve,setReserve]=useState('0');const [expenses,setExpenses]=useState('0');
 const [busy,setBusy]=useState(false);const [loading,setLoading]=useState(!!buildingId);const [error,setError]=useState('');const [confirmed,setConfirmed]=useState(false);
 const [blocked,setBlocked]=useState(false);
 const [savedId,setSavedId]=useState('');const requestId=useRef(crypto.randomUUID());
 const pendingPayload=useRef<{details:object;history:object}|null>(null);
 const headingRef=useRef<HTMLHeadingElement>(null);
 useEffect(()=>{setUnitPage(0);headingRef.current?.focus();headingRef.current?.scrollIntoView({block:'nearest'});},[step,mode]);
 useEffect(()=>{if(!buildingId)return;let active=true;
  void(async()=>{try{
   const [building,apartments,payments,expenses,history]=await Promise.all([supabase.from('buildings').select('name,address,total_floors,property_kind,monthly_target,balance,opening_cash_includes_history,historical_monthly_collections_total,historical_exceptional_collections_total,historical_expenses_total,manager_name,manager_phone,manager2_name,manager2_phone,manager3_name,manager3_phone').eq('id',buildingId).single(),supabase.from('apartments').select('unit_number,resident_name').eq('building_id',buildingId),supabase.from('payments').select('id').eq('building_id',buildingId).limit(1),supabase.from('expenses').select('id').eq('building_id',buildingId).limit(1),supabase.from('historical_monthly_allocations').select('apartment_id').eq('building_id',buildingId).limit(1)]);
   if(building.error||apartments.error||payments.error||expenses.error||history.error)throw Error('تعذر تحميل بيانات العمارة. اقفل الخطوات وافتحها مرة أخرى.');
   if(!active)return;
   if(!editMode&&(Number(building.data.balance)||building.data.opening_cash_includes_history||Number(building.data.historical_monthly_collections_total)||Number(building.data.historical_exceptional_collections_total)||Number(building.data.historical_expenses_total)||payments.data?.length||expenses.data?.length||history.data?.length)){setBlocked(true);setError('العمارة فيها حسابات مسجلة بالفعل. النقل مخصص للبداية أو بعد التصفير؛ استخدم بيانات العمارة لتعديل الحسابات الحالية.');return;}
   setName(building.data.name);setPropertyKind((building.data.property_kind||'building') as PropertyKind);setAddress(building.data.address||'');setFloors(String(building.data.total_floors||1));setFee(building.data.monthly_target?String(building.data.monthly_target):'');
   const rows=(apartments.data||[]).map((a:{unit_number:string;resident_name:string})=>({unitNumber:a.unit_number,residentName:a.resident_name||'',monthlyPaid:'0',exceptionalPaid:'0'})).sort((a,b)=>a.unitNumber.localeCompare(b.unitNumber,'ar',{numeric:true}));
   setUnits(rows);setCount(rows.length?String(rows.length):'');
   const bd=building.data as Record<string,string|null>;
   setManagers([{name:bd.manager_name||'',phone:bd.manager_phone||''},{name:bd.manager2_name||'',phone:bd.manager2_phone||''},{name:bd.manager3_name||'',phone:bd.manager3_phone||''}]);
  }catch(failure){if(active)setError(failure instanceof Error?failure.message:'تعذر التحميل');}finally{if(active)setLoading(false);}})();return()=>{active=false};
 },[buildingId]);
 const months=historicalDueMonths(start,end);const monthlyDue=Number(fee||0)*months;
 const monthAfter=(m:string)=>{const [y,mo]=m.split('-').map(Number);const t=y*12+mo;return `${Math.floor(t/12)}-${String(t%12+1).padStart(2,'0')}`;};
 const accountsStart=mode==='transfer'?monthAfter(end):start;
 const curMonths=historicalDueMonths(accountsStart);const curDue=Number(fee||0)*curMonths;
 const monthlyTotal=mode==='transfer'?sum(units,'monthlyPaid'):0;
 const perUnitNum=exSplit==='per'?Number(perUnit||0):(units.length?Math.round(Number(exTotal||0)*100/units.length)/100:0);
 const exceptionalTotal=exOn?sum(units,'exceptionalPaid'):0;
 const exceptionalDue=exOn?perUnitNum*units.length:0;
 const changeUnit=(index:number,key:keyof UnitDraft,value:string)=>{setUnits(rows=>rows.map((row,i)=>i===index?{...row,[key]:value}:row));setConfirmed(false);};
 const validate=(targetStep:number)=>{
  if(targetStep===0){
   if(!name.trim())return 'اكتب اسم العقار.';
   if(!Number.isInteger(Number(count))||Number(count)<1||Number(count)>10000)return 'اكتب عدد '+unitPlural+' صحيح (١–١٠٠٠٠).';
   if(!Number.isInteger(Number(floors))||Number(floors)<1||Number(floors)>100)return 'اكتب عدد الأدوار صحيح (١–١٠٠).';
   if(!managers[0].name.trim())return 'اكتب اسم مدير العقار.';
   if(managers[0].phone.replace(/\D/g,'').length<8)return 'اكتب رقم موبايل صحيح لمدير العقار.';
   if(managers.slice(1).some(m=>m.name.trim()&&m.phone.replace(/\D/g,'').length<8))return 'اكتب رقم موبايل لكل مدير إضافي كتبت اسمه، أو سيب اسمه فاضي.';
   return '';
  }
  if(targetStep===1){
   if(!validMoney(fee)||Number(fee)<=0)return 'اكتب الاشتراك الشهري لكل '+unitLabel+' (أكبر من صفر).';
   if(mode==='transfer'){
    if(!start||!end||start<'1900-01'||start>end||end>currentCollectionMonth())return 'حدد أول شهر وآخر شهر في الحسابات القديمة، دون شهر مستقبلي.';
    if(units.some(u=>!validMoney(u.monthlyPaid||'0')||Number(u.monthlyPaid)>monthlyDue))return 'راجع المدفوع الشهري: لا يتجاوز المطلوب عن الفترة لكل شقة.';
    if(units.reduce((n,u)=>n+Math.ceil(Number(u.monthlyPaid||0)/Number(fee)),0)>1500)return 'الفترة والمدفوعات تتجاوز الحد المتاح (١٥٠٠ شهر للشقق).';
   }
   return '';
  }
  if(targetStep===2){
   if(hasExceptional){
    if(exSplit==='total'&&(!validMoney(exTotal)||Number(exTotal)<=0))return 'اكتب إجمالي التحصيل الاستثنائي.';
    if(!(perUnitNum>0))return 'اكتب المطلوب من كل '+unitLabel+' في البند الاستثنائي.';
    if(title.trim().length<3)return 'اكتب اسم البند الاستثنائي (٣ حروف على الأقل).';
    if(units.some(u=>!validMoney(u.exceptionalPaid||'0')||Number(u.exceptionalPaid)>perUnitNum))return 'المدفوع في البند لا يزيد عن المطلوب لكل شقة.';
   }
   return '';
  }
  if(targetStep>=3&&!editMode){
   if(!validMoney(cash)||Number(cash)<0)return 'اكتب الموجود فعلًا في الخزينة (أو صفر).';
   if(!validMoney(reserve)||Number(reserve)>Number(cash||0))return 'المخصص للطوارئ جزء من الخزينة ولا يزيد عنها.';
   if(!validMoney(expenses))return 'راجع إجمالي المصروفات القديمة.';
  }
  return '';
 };
 const next=()=>{const failure=validate(step);if(failure){setError(failure);return;}setError('');setConfirmed(false);
  if(step===0){setUnits(rows=>Array.from({length:Number(count)},(_,i)=>rows[i]||{unitNumber:String(i+1),residentName:'',monthlyPaid:'0',exceptionalPaid:'0'}));}
  setStep(Math.min(4,step+1));
 };
 const finish=async()=>{
  if(busy||loading)return;
  if(editMode){
   if(!onSaveEdit){setError('تعذر حفظ التعديلات. اقفل وأعد المحاولة.');return;}
   if(!confirmed){setError('راجع البيانات وفعّل التأكيد قبل الحفظ.');return;}
   setBusy(true);setError('');
   try{
    await onSaveEdit({name:name.trim(),propertyKind,address:address.trim(),totalFloors:Number(floors)||1,totalUnits:Number(count)||0,monthlyTarget:Number(fee)||0,applyMonthlyFeeToAll:applyFeeAll,managers:managers.map(m=>({name:m.name.trim(),phone:m.phone.trim()})),residents:units.filter(u=>u.residentPhone||u.residentName).map(u=>({unitNumber:u.unitNumber,name:u.residentName||'',phone:u.residentPhone||''}))});
    onDone();
   }catch(failure){setError(failure instanceof Error?failure.message:'تعذر حفظ التعديلات. أعد المحاولة.');}
   finally{setBusy(false);}
   return;
  }
  const failure=validate(3);
  if(failure){setError(failure);return;}
  if(!validMoney(cash)||!validMoney(reserve)||Number(reserve)>Number(cash)||!validMoney(expenses)){setError('اكتب الموجود فعلًا بالخزينة. صندوق الطوارئ جزء منها ولا يزيد عنها.');return;}
  if(!confirmed){setError('راجع الأرقام وفعّل تأكيد المراجعة قبل الحفظ.');return;}
  setBusy(true);setError('');const release=holdMembership();const actorId=user?.id;
  try{
   // Freeze a possibly committed request after a network failure: retry the same
   // payload and key, so creation/history cannot be duplicated.
   pendingPayload.current??={details:{name:name.trim(),address:address.trim(),propertyKind,totalUnits:Number(count),totalFloors:Number(floors),monthlyTarget:Number(fee),managerName:managers[0].name.trim(),managerPhone:managers[0].phone.trim(),manager2Name:managers[1].name.trim(),manager2Phone:managers[1].phone.trim(),manager3Name:managers[2].name.trim(),manager3Phone:managers[2].phone.trim()},history:{mode,startMonth:mode==='new'?currentCollectionMonth():start,endMonth:mode==='new'?currentCollectionMonth():end,cash:Number(cash),reserve:Number(reserve),expenses:mode==='transfer'?Number(expenses):0,exceptionalTitle:title.trim(),exceptionalPerUnit:mode==='transfer'&&hasExceptional?perUnitNum:0,units:units.map(u=>({unitNumber:u.unitNumber,residentName:u.residentName,monthlyPaid:mode==='transfer'?Number(u.monthlyPaid||0):0,exceptionalPaid:mode==='transfer'&&hasExceptional?Number(u.exceptionalPaid||0):0}))}};
   const saved=savedId?{id:savedId}:await completeNeonBuildingSetup(requestId.current,pendingPayload.current.details,pendingPayload.current.history,buildingId||null);
   if(activeUser.current!==actorId)throw Error('تم تغيير الحساب أثناء الحفظ.');
   const contacts=units.filter(u=>u.residentPhone||u.residentName).map(u=>({unitNumber:u.unitNumber,name:u.residentName||'',phone:u.residentPhone||''}));
   if(contacts.length)await supabase.rpc('set_building_resident_contacts',{p_building_id:saved.id,p_rows:contacts});
   setSavedId(saved.id);await refreshProfile(saved.id);onDone();
  }catch(failure){if(failure&&typeof failure==='object'&&'httpStatus' in failure&&[400,403,404,409].includes(Number(failure.httpStatus))){pendingPayload.current=null;requestId.current=crypto.randomUUID();}setError(failure instanceof Error?failure.message:'تعذر تأكيد الحفظ. أعد المحاولة بنفس البيانات.');}
  finally{release();setBusy(false);}
 };
 useAndroidBackLayer(true, () => { if (!busy) onCancel(); });
 const frozen=busy||!!pendingPayload.current;
 const visibleUnits=units.slice(unitPage*20,unitPage*20+20);
 const pageControls=units.length>20?<div className="flex items-center justify-between gap-2 text-xs"><button type="button" disabled={unitPage===0} onClick={()=>setUnitPage(v=>v-1)} className="min-h-11 px-2 text-teal-800 disabled:opacity-40">الشقق السابقة</button><span>شقق {unitPage*20+1}–{Math.min(units.length,unitPage*20+20)} من {units.length}</span><button type="button" disabled={(unitPage+1)*20>=units.length} onClick={()=>setUnitPage(v=>v+1)} className="min-h-11 px-2 text-teal-800 disabled:opacity-40">الشقق التالية</button></div>:null;


 const payStateOf=(u:UnitDraft,key:'month'|'ex'):PayState=>(key==='month'?u.monthState:u.exState)||'none';
 const setPayState=(i:number,key:'month'|'ex',state:PayState,due:number)=>setUnits(rows=>rows.map((r,k)=>k!==i?r:(key==='month'
  ?{...r,monthState:state,monthlyPaid:state==='full'?String(due):state==='none'?'0':r.monthlyPaid}
  :{...r,exState:state,exceptionalPaid:state==='full'?String(due):state==='none'?'0':r.exceptionalPaid})));
 const payCounts=(key:'month'|'ex')=>{const full=units.filter(u=>payStateOf(u,key)==='full').length;const part=units.filter(u=>payStateOf(u,key)==='part').length;return {full,part,none:units.length-full-part};};
 const payList=(key:'month'|'ex',due:number,amountKey:'monthlyPaid'|'exceptionalPaid')=>{
  const c=payCounts(key);
  const total=units.reduce((n,u)=>n+Number(u[amountKey]||0),0);
  return <section className={wCard}>
   <div className="flex items-start justify-between gap-2">
    <p className="m-0 text-[12.5px] font-extrabold text-[#0b2850]">{key==='month'?'مين دفع الاشتراك؟':'مين دفع في التحصيل؟'}</p>
    <span className="shrink-0 text-[12.5px] font-black text-[#0b2850]">{money(total)} ج.م</span>
   </div>
   <p className="m-0 mt-1 text-[11px] leading-6 text-slate-400">نفس الحالات: دفع كامل، دفع جزء، واكتب المبلغ، ولا ما دفعش.</p>
   <div className="mt-2 flex flex-wrap justify-end gap-1.5">
    <span className="rounded-full border border-[#ccfbf1] bg-[#f0fdfa] px-2 py-1 text-[10.5px] font-bold text-[#0f766e]">{c.full} كامل</span>
    <span className="rounded-full border border-[#fde68a] bg-[#fffbeb] px-2 py-1 text-[10.5px] font-bold text-[#b45309]">{c.part} جزء</span>
    <span className="rounded-full border border-[#fee2e2] bg-[#fff1f2] px-2 py-1 text-[10.5px] font-bold text-[#be123c]">{c.none} لم يدفع</span>
   </div>
   <div className="mt-2.5 flex gap-2">
    <button type="button" onClick={()=>setUnits(rows=>rows.map(u=>key==='month'?{...u,monthState:'full',monthlyPaid:String(due)}:{...u,exState:'full',exceptionalPaid:String(due)}))} className="min-h-10 flex-1 rounded-[11px] border border-[#ccfbf1] bg-[#f0fdfa] text-[11.5px] font-bold text-[#0f766e]">الكل دفع</button>
    <button type="button" onClick={()=>setUnits(rows=>rows.map(u=>key==='month'?{...u,monthState:'none',monthlyPaid:'0'}:{...u,exState:'none',exceptionalPaid:'0'}))} className="min-h-10 flex-1 rounded-[11px] border border-[#e2e8f0] bg-[#f8fafc] text-[11.5px] font-bold text-slate-600">مفيش حد دفع</button>
   </div>
   {pageControls}
   <div className="mt-2 space-y-2">{visibleUnits.map((u,i)=>{
     const st=payStateOf(u,key);
     return <div key={u.unitNumber} className="rounded-xl border border-[#e2e8f0] p-2.5">
      <div className="flex items-center justify-between gap-2">
       <div className="flex min-w-0 items-center gap-2">
        <span className="grid h-6 w-6 shrink-0 place-items-center rounded-[8px] bg-[#f1f5f9] text-[11px] font-black text-[#0b2850]">{u.unitNumber}</span>
        <span className="min-w-0">
         <input value={u.residentName} onChange={e=>changeUnit(unitPage*20+i,'residentName',e.target.value)} placeholder="اسم الساكن (اختياري)" className="w-full border-0 bg-transparent p-0 text-[12px] font-bold text-[#0b2850] placeholder:font-normal placeholder:text-slate-400 focus:outline-none"/>
         <input value={u.residentPhone||''} inputMode="tel" dir="ltr" onChange={e=>changeUnit(unitPage*20+i,'residentPhone' as keyof UnitDraft,e.target.value)} placeholder="01xxxxxxxxx" aria-label={'موبايل الساكن شقة '+u.unitNumber} className="w-full border-0 bg-transparent p-0 text-[10.5px] text-slate-500 placeholder:text-slate-300 focus:outline-none"/>
         <small className="block text-[10.5px] text-slate-400">عليه {money(Math.max(0,due-Number(u[amountKey]||0)))}</small>
        </span>
       </div>
       <div className="flex shrink-0 gap-1">
        {(['full','part','none'] as PayState[]).map(state=><button key={state} type="button" aria-pressed={st===state} onClick={()=>setPayState(unitPage*20+i,key,state,due)} className={'min-h-8 rounded-full px-2 text-[10.5px] font-bold '+(st===state?'bg-[#0f766e] text-white':'border border-[#e2e8f0] bg-white text-slate-500')}>{PAY_LABEL[state]}</button>)}
       </div>
      </div>
      {st==='part'&&<input className={wInput+' mt-2'} type="number" min="0" max={due} step="0.01" aria-label={'المدفوع للشقة '+u.unitNumber} value={u[amountKey]} onChange={e=>changeUnit(unitPage*20+i,amountKey,e.target.value)} placeholder={'المبلغ المدفوع من '+money(due)}/>}
     </div>;
   })}</div>
   <p className="m-0 mt-2 text-[11.5px] font-bold text-teal-800">{key==='month'?'المحصّل الشهري القديم':'المحصّل الاستثنائي القديم'}: {money(total)} جنيه</p>
  </section>;
 }; const WSTEPS=['العقار','الاشتراك','استثنائي','البداية','المراجعة'];
 const WSUBS=['خطوة 1 من 5 · بيانات أساسية، دقيقة واحدة','خطوة 2 من 5 · الاشتراك الشهري','خطوة 3 من 5 · تحصيل لمرة واحدة، لو موجود','خطوة 4 من 5 · من أين تبدأ الحسابات','خطوة 5 من 5 · راجع قبل الحفظ'];
 const wCard='rounded-[20px] border border-[#dfe9f5] bg-white p-4 shadow-[0_3px_12px_#12345a06]';
 const wLabel='mb-1.5 block text-[11.5px] font-bold text-slate-500';
 const wInput='h-11 w-full rounded-[11px] border border-[#e2e8f0] bg-[#f8fafc] px-3 text-[13px] text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-teal-500';
 return <section data-building-setup dir="rtl" className="mx-auto w-full max-w-xl space-y-4 rounded-3xl bg-white p-4 text-slate-800 sm:p-6">
  <div className="flex items-start justify-between gap-3">
   <div className="min-w-0">
    <h2 ref={headingRef} tabIndex={-1} className="m-0 text-[19px] font-black text-[#0c2850] outline-none">{!mode?'ابدأ حسابات عقارك':WSTEPS[step]}</h2>
    <p className="m-0 mt-1 text-[11.5px] text-slate-500">{!mode?'اختار طريقة البداية، وهنمشي معاك خطوة بخطوة.':WSUBS[step]}</p>
   </div>
   <button data-tour="building-close" type="button" disabled={busy} onClick={onCancel} aria-label="إغلاق" className="grid h-[34px] w-[34px] shrink-0 place-items-center rounded-[10px] bg-slate-100 text-slate-500"><X className="h-4 w-4"/></button>
  </div>
  {loading?<p role="status">جارٍ تحميل بيانات العمارة...</p>:<>
  {blocked?null:!mode?<div className="space-y-3"><button data-tour="setup-choose-new" type="button" onClick={()=>{setMode('new');setError('');}} className="w-full rounded-2xl border border-teal-200 bg-teal-50 p-5 text-right"><strong className="block text-lg text-teal-800">تسجيل عقار جديد</strong><span className="mt-2 block text-sm">اختار عمارة أو كومباوند أو قرية، وابدأ الاشتراكات من الشهر الحالي.</span></button><button type="button" onClick={()=>{setMode('transfer');setError('');}} className="w-full rounded-2xl border border-sky-200 bg-sky-50 p-5 text-right"><strong className="block text-lg text-sky-900">نقل حسابات عمارتك</strong><span className="mt-2 block text-sm">سجّل الشهور والمدفوعات القديمة لكل شقة، ثم رصيد الخزينة الحالي.</span></button></div>:<>
  <div className="flex gap-[5px]" aria-label="تقدم التسجيل">{[0,1,2,3,4].map(n=><div key={n} className="flex-1"><div className={`h-1 rounded-full ${step>=n?'bg-teal-700':'bg-slate-200'}`}/><p className={`m-0 mt-1.5 text-[9px] font-extrabold ${step>=n?'text-teal-700':'text-slate-400'}`}>{WSTEPS[n]}</p></div>)}</div>
  <fieldset disabled={frozen} className="space-y-3 disabled:opacity-70">
  {step===0&&<div data-tour="building-form">
   <div className={wCard}>
    <span className={wLabel}>نوع العقار</span>
    <div className="flex gap-1 rounded-xl bg-[#eef2f7] p-1" role="group" aria-label="نوع العقار">
     {([['building','عمارة سكنية'],['compound','كومباوند'],['village','فيلات']] as const).map(([k,l])=><button key={k} type="button" aria-pressed={propertyKind===k} onClick={()=>{setPropertyKind(k as PropertyKind);setConfirmed(false);}} className={`min-h-10 flex-1 rounded-[9px] px-1 text-[12px] font-bold transition ${propertyKind===k?'bg-white text-[#0b2850] shadow-[0_2px_6px_#12345a14]':'text-slate-500'}`}>{l}</button>)}
    </div>
    <label className="mt-3 block"><span className={wLabel}>{propertyKind==='building'?'اسم العمارة':propertyKind==='village'?'اسم القرية':'اسم المجمع'}</span><input data-tour="building-name" className={wInput} value={name} onChange={e=>setName(e.target.value)} placeholder="مثال: برج الياسمين 7"/></label>
    <label className="mt-3 block"><span className={wLabel}>العنوان</span><input data-tour="building-address" className={wInput} value={address} onChange={e=>setAddress(e.target.value)} placeholder="الحي، المدينة"/></label>
    <div className="mt-3 grid grid-cols-2 gap-2.5">
     <label className="block"><span className={wLabel}>عدد {unitPlural}</span><input data-tour="building-units" className={wInput} type="number" min="1" max="10000" disabled={!!buildingId&&units.length>0} value={count} onChange={e=>setCount(e.target.value)} placeholder="24"/></label>
     <label className="block"><span className={wLabel}>{propertyKind==='building'?'عدد الأدوار':'عدد الأدوار (استخدم 1 للفيلات)'}</span><input className={wInput} type="number" min="1" max="100" value={floors} onChange={e=>setFloors(e.target.value)} placeholder="7"/></label>
    </div>
    <p className="m-0 mt-2.5 text-[11px] leading-6 text-slate-400">كل الحقول هنا مطلوبة. تقدر تعدلها بعدين من إعدادات العمارة.</p>
   </div>
   <section className={wCard}>
    <p className="m-0 text-[12px] font-extrabold text-[#0b2850]">مدير {propertyKind==='building'?'العمارة':propertyKind==='village'?'القرية':'المجمع'}</p>
    <p className="m-0 mt-1 text-[11px] leading-6 text-slate-400">الأسماء والأرقام دي بتظهر للسكان في بوابتهم عشان يعرفوا يتواصلوا مع الإدارة.</p>
    {managers.map((m,i)=><div key={i} className="mt-3">
      <span className={wLabel}>{i===0?'مدير العمارة (مطلوب)':'مدير إضافي '+i+' (اختياري)'}</span>
      <div className="grid grid-cols-2 gap-2">
       <input data-tour={i===0?'building-manager':undefined} className={wInput} value={m.name} aria-label={'اسم المدير '+(i+1)} onChange={e=>setManager(i,'name',e.target.value)} placeholder="الاسم"/>
       <input className={wInput} value={m.phone} inputMode="tel" dir="ltr" aria-label={'موبايل المدير '+(i+1)} onChange={e=>setManager(i,'phone',e.target.value)} placeholder="01xxxxxxxxx"/>
      </div>
    </div>)}
   </section>
   {buildingId&&<p className="m-0 text-xs text-amber-800">النقل متاح قبل تسجيل العمليات المالية أو بعد تصفيرها. الاشتراك المكتوب سيطبق على الشقق الحالية عند تأكيد الحفظ.</p>}
  </div>}
  {step===1&&<>
   <section className={wCard}>
    <label className="block"><span className={wLabel}>الاشتراك الشهري لكل {unitLabel} (ج.م)</span><input className={wInput} type="number" min="0.01" step="0.01" value={fee} onChange={e=>setFee(e.target.value)} placeholder="1200"/></label>
    {mode==='transfer'?<div className="mt-3 grid grid-cols-2 gap-2.5">
      <label className="block"><span className={wLabel}>أول شهر في الحسابات القديمة</span><input className={wInput} type="month" max={end} value={start} onChange={e=>setStart(e.target.value)}/></label>
      <label className="block"><span className={wLabel}>آخر شهر في الحسابات القديمة</span><input className={wInput} type="month" min={start} max={currentCollectionMonth()} value={end} onChange={e=>setEnd(e.target.value)}/></label>
    </div>:<p className="m-0 mt-2.5 text-[11px] leading-6 text-slate-400">الشهر اللي تبدأ منه الحسابات هتختاره في خطوة البداية.</p>}
    {mode==='transfer'&&<p className="m-0 mt-2.5 rounded-xl bg-[#f0fdfa] p-3 text-[11.5px] leading-7 text-[#115e59]">عن الفترة من {start} إلى {end}: المطلوب من كل {unitLabel} <strong>{money(monthlyDue)} ج.م</strong> ({months} شهر × {money(Number(fee||0))}).</p>}
   </section>
   {editMode&&<section className={wCard}>
    <label className="flex min-h-11 items-start gap-2.5 text-[12px]"><input type="checkbox" className="mt-0.5 h-4 w-4" checked={applyFeeAll} onChange={e=>setApplyFeeAll(e.target.checked)}/><span>تطبيق الاشتراك على كل {unitPlural} الحالية عند الحفظ</span></label>
    <p className="m-0 mt-2 rounded-xl bg-[#fffbeb] p-3 text-[11px] leading-7 text-[#78350f]">لو فعّلت الخيار ده، الاشتراك المكتوب فوق هيستبدل أي اشتراك مخصص لأي {unitLabel} حاليًا.</p>
   </section>}
   {mode==='transfer'&&payList('month',monthlyDue,'monthlyPaid')}
  </>}
  {step===2&&<>
   {editMode?<section className={wCard}>
    <p className="m-0 text-[12.5px] font-extrabold text-[#0b2850]">التحصيلات الاستثنائية</p>
    <p className="m-0 mt-2 text-[11.5px] leading-7 text-slate-500">التحصيلات الاستثنائية المسجلة على {propertyKind==='building'?'العمارة':'العقار'} بتتدار من شاشة «التحصيلات الاستثنائية»، وبتتضاف أو تتشال من هناك. الخطوة دي مش بتضيف تحصيل جديد وقت تعديل البيانات.</p>
   </section>:<section className={wCard}>
    <span className={wLabel}>عندك تحصيل استثنائي؟</span>
    <div className="flex gap-1 rounded-xl bg-[#eef2f7] p-1">
     {([[true,'فيه تحصيل'],[false,'لا مفيش']] as const).map(([v,l])=><button key={l} type="button" aria-pressed={hasExceptional===v} onClick={()=>setHasExceptional(v)} className={`min-h-10 flex-1 rounded-[9px] px-1 text-[12px] font-bold transition ${hasExceptional===v?'bg-white text-[#0b2850] shadow-[0_2px_6px_#12345a14]':'text-slate-500'}`}>{l}</button>)}
    </div>
    {!hasExceptional?<p className="m-0 mt-2.5 text-[11.5px] leading-7 text-slate-500">لو مفيش تحصيل استثنائي، اضغط التالي.</p>:<>
     <label className="mt-3 block"><span className={wLabel}>اسم التحصيل الاستثنائي</span><input className={wInput} value={title} onChange={e=>setTitle(e.target.value)} placeholder="مثال: تركيب أسانسير"/></label>
     <span className={wLabel+' mt-3 block'}>إزاي بتتقسم على شقق؟</span>
     <div className="flex gap-1 rounded-xl bg-[#eef2f7] p-1">
      {([['per','مبلغ لكل شقة'],['total','إجمالي يتقسم']] as const).map(([k,l])=><button key={k} type="button" aria-pressed={exSplit===k} onClick={()=>setExSplit(k)} className={`min-h-10 flex-1 rounded-[9px] px-1 text-[12px] font-bold transition ${exSplit===k?'bg-white text-[#0b2850] shadow-[0_2px_6px_#12345a14]':'text-slate-500'}`}>{l}</button>)}
     </div>
     {exSplit==='per'
      ?<label className="mt-3 block"><span className={wLabel}>المطلوب من كل {unitLabel} (ج.م)</span><input className={wInput} type="number" min="0.01" step="0.01" value={perUnit} onChange={e=>setPerUnit(e.target.value)} placeholder="1000"/></label>
      :<label className="mt-3 block"><span className={wLabel}>إجمالي التحصيل (ج.م)</span><input className={wInput} type="number" min="0.01" step="0.01" value={exTotal} onChange={e=>setExTotal(e.target.value)} placeholder="14000"/></label>}
     <p className="m-0 mt-2 rounded-xl bg-[#f0fdfa] p-3 text-[11.5px] leading-7 text-[#115e59]">اكتب المبلغ، وهنحسب الإجمالي والمحصّل. المطلوب {money(exceptionalDue)} ج.م عن {units.length} {unitLabel}، والمحصّل {money(exceptionalTotal)} ج.م.</p>
    </>}
   </section>}
   {hasExceptional&&!editMode&&payList('ex',perUnitNum,'exceptionalPaid')}
  </>}
  {step===3&&<>
   <section className={wCard}>
    {editMode?<p className="m-0 text-[12.5px] font-extrabold text-[#0b2850]">رصيد الخزينة الحالي: {money(Number(currentBalance||0))} ج.م</p>:mode==='transfer'?<p className="m-0 text-[12.5px] font-extrabold text-[#0b2850]">الحسابات الجارية تبدأ من {accountsStart}</p>:<label className="block"><span className={wLabel}>الشهر اللي تبدأ منه الحسابات</span><input className={wInput} type="month" max={currentCollectionMonth()} value={start} onChange={e=>{setStart(e.target.value);setConfirmed(false);}}/></label>}
    <p className="m-0 mt-2 text-[11px] leading-6 text-slate-400">من {accountsStart} لحد النهاردة {curMonths} شهر. المستحق لكل {unitLabel} {money(curDue)} جنيه.</p>
   </section>
   {editMode?<section className={wCard}>
    <p className="m-0 text-[11px] leading-7 text-slate-400">أرصدة {propertyKind==='building'?'العمارة':'العقار'} بتتعدل من إعدادات الأرصدة والحسابات القديمة، مش من هنا. الخطوة دي بتوريك الرصيد الحالي بس.</p>
    <div className="mt-2 flex flex-col gap-2">
     {onReloadBalances&&<button type="button" onClick={onReloadBalances} className="min-h-11 rounded-[11px] border border-[#e2e8f0] bg-white text-[12px] font-bold text-teal-800">إعادة تحميل أرصدة {propertyKind==='building'?'العمارة':'العقار'}</button>}
     {onOpenFinancials&&<button type="button" onClick={onOpenFinancials} className="min-h-11 rounded-[11px] border border-[#e2e8f0] bg-white text-[12px] font-bold text-slate-700">إعدادات الأرصدة والحسابات القديمة</button>}
     {onGuidedSetup&&<button type="button" onClick={onGuidedSetup} className="min-h-11 rounded-[11px] border border-[#ccfbf1] bg-[#f0fdfa] text-[12px] font-bold text-[#0f766e]">تسجيل الحسابات خطوة بخطوة</button>}
    </div>
   </section>:<><section className={wCard}>
    <label className="block"><span className={wLabel}>الموجود حاليًا في خزينة {propertyKind==='building'?'العمارة':'العقار'} (ج.م)</span><input className={wInput} type="number" min="0" step="0.01" value={cash} onChange={e=>{setCash(e.target.value);setConfirmed(false);}} placeholder="50000"/></label>
    <p className="m-0 mt-2 text-[11px] leading-6 text-slate-400">اكتب الفلوس الموجودة فعلًا بعد المصروفات القديمة. المدفوعات السابقة تتسجل لحساب الشقق، ومش هتتضاف على الخزينة مرة ثانية.</p>
    <label className="mt-3 block"><span className={wLabel}>المخصص للطوارئ من الخزينة (ج.م)</span><input className={wInput} type="number" min="0" max={cash} step="0.01" value={reserve} onChange={e=>{setReserve(e.target.value);setConfirmed(false);}}/></label>
    {mode==='transfer'&&<label className="mt-3 block"><span className={wLabel}>إجمالي المصروفات القديمة — اختياري (ج.م)</span><input className={wInput} type="number" min="0" step="0.01" value={expenses} onChange={e=>{setExpenses(e.target.value);setConfirmed(false);}}/></label>}
   </section>
  </>}
  </>}
  {step===4&&<>
   <section className={wCard} data-setup-review>
    <div className="space-y-1.5 text-[11.5px] text-slate-600">
     <p className="m-0 text-[12.5px] font-extrabold text-[#0b2850]">{name||'—'} • {count} {unitLabel} • الاشتراك {money(Number(fee))} جنيه</p>
     {mode==='transfer'&&<><p className="m-0">المطلوب الشهري عن الفترة: {money(monthlyDue*units.length)} جنيه</p><p className="m-0">المحصّل الشهري: {money(monthlyTotal)} جنيه</p><p className="m-0">المطلوب الاستثنائي: {money(exceptionalDue)} جنيه</p><p className="m-0">المحصّل الاستثنائي: {money(exceptionalTotal)} جنيه</p><p className="m-0 font-bold text-rose-700">المتبقي القديم على الشقق: {money(monthlyDue*units.length-monthlyTotal+exceptionalDue-exceptionalTotal)} جنيه</p></>}
     <p className="m-0">الحسابات الجارية من {accountsStart} — {curMonths} شهر، المستحق لكل {unitLabel} {money(curDue)} جنيه</p>
     {editMode?<p className="m-0 font-bold text-teal-800">رصيد الخزينة الحالي: {money(Number(currentBalance||0))} جنيه</p>:<><p className="m-0 font-bold text-teal-800">رصيد الخزينة عند البداية: {money(Number(cash||0))} جنيه</p>
     <p className="m-0">منه مخصص للطوارئ: {money(Number(reserve||0))} جنيه</p></>}
     <p className="m-0 text-[10.5px] leading-6 text-slate-400">الحسابات القديمة تُحفظ كتسويات سابقة، بدون إصدار إيصالات جديدة. الشهور التالية تستمر تلقائيًا حسب الاشتراك.</p>
    </div>
    <label className="mt-3 flex min-h-11 items-center gap-2.5 text-[12px]"><input type="checkbox" className="h-4 w-4" checked={confirmed} onChange={e=>setConfirmed(e.target.checked)}/>راجعت مدفوعات الشقق ورصيد الخزينة وأؤكد صحتها</label>
   </section>
  </>}
  </fieldset>
  {pendingPayload.current&&<p role="status" className="text-xs text-amber-800">تم إرسال الأرقام للحفظ. لو الاتصال انقطع، أعد تأكيد نفس الطلب لمنع تكرار الحسابات.</p>}
  <div className="space-y-2.5">{step===4?<button type="button" disabled={busy||!confirmed} onClick={()=>void finish()} className="flex min-h-12 w-full items-center justify-center gap-1.5 rounded-[13px] bg-teal-700 p-3 text-[13.5px] font-bold text-white disabled:opacity-50">{busy?'جارٍ الحفظ...':savedId?'تحديث بيانات الحساب':'حفظ وبدء الاستخدام'}</button>:<button type="button" disabled={frozen} onClick={next} className="flex min-h-12 w-full items-center justify-center gap-1.5 rounded-[13px] bg-teal-700 p-3 text-[13.5px] font-bold text-white">التالي</button>}<button type="button" disabled={frozen} onClick={()=>{setError('');setConfirmed(false);if(step===0){if(editMode)onCancel();else setMode(null);}else setStep(step-1);}} className="flex min-h-12 w-full items-center justify-center rounded-[13px] border border-[#e2e8f0] bg-white p-3 text-[13.5px] font-bold text-slate-700">السابق</button></div>
  </>}
  </>}
  {error&&<p role="alert" className="rounded-xl bg-rose-50 p-3 text-sm leading-7 text-rose-700">{error}</p>}
 </section>;
}
