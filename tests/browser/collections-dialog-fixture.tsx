import React, { StrictMode, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { CollectionsView } from '../../src/components/CollectionsView';
import { useBodyScrollLock } from '../../src/hooks/useBodyScrollLock';
import type { Apartment, Building, Payment, PaymentAuditLog } from '../../src/types';
const params = new URLSearchParams(location.search);
// ?units=10,2,3,11,8,12,1 renders exactly those unit labels, so the list order
// can be asserted against labels that differ from their numeric order.
const unitLabels = params.get('units')?.split(',').filter(Boolean);
// ?phone=... puts one stored number on every apartment, for the WhatsApp path.
const fixturePhone = params.get('phone') ?? '';
const count = params.get('count') === '365' ? 365 : 14;
const village = count === 365;
const building: Building = {id:'fixture',name:village?'قرية اختبار':'اختبار النوافذ',propertyKind:village?'village':'building',address:'',totalUnits:count,balance:0,monthlyTarget:count*1000,reserveFund:0,managerName:'',managerPhone:''};
const labels = unitLabels && unitLabels.length ? unitLabels : Array.from({length:count},(_,i)=>String(i+1));
const apartments: Apartment[] = labels.map((label,i)=>({id:String(i+1),buildingId:'fixture',unitNumber:label,floor:1,residentName:'ساكن تجريبي',residentPhone:fixturePhone,isOwner:true,monthlyFee:1000,status:'pending',overdueMonths:1}));
function Lock({active}:{active:boolean}){useBodyScrollLock(active);return null;}
function Fixture(){
 const [units,setUnits]=useState(apartments);const [visible,setVisible]=useState(true);
 const receiptsPerUnit = Number(params.get('payments') ?? 0);
// ?audit=5 renders five audit rows, so the audit list layout can be checked too.
const auditRows = Number(params.get('audit') ?? 0);
const auditLogs: PaymentAuditLog[] = Array.from({length:auditRows},(_,i)=>({id:`audit-${i}`,action:['create','update','delete'][i%3] as PaymentAuditLog['action'],paymentId:`receipt-1-${i}`,apartmentId:'1',unitNumber:`شقة ${i+1}`,buildingId:'fixture',timestamp:new Date(Date.now()-i*3600000).toISOString(),performedBy:'مدير العمارة',previousData:{amount:1000+i},newData:{amount:1500+i},notes:i%2?'تعديل مبلغ الدفعة بعد المراجعة':''}));
const [payments,setPayments]=useState<Payment[]>(()=>{
 if(receiptsPerUnit>0) return apartments.flatMap(apt=>Array.from({length:receiptsPerUnit},(_,i)=>({id:`receipt-${apt.id}-${i}`,apartmentId:apt.id,buildingId:'fixture',unitNumber:apt.unitNumber,residentName:apt.residentName,amount:1000,date:`2026-12-0${(i%9)+1}`,month:'2026-12',method:i%2?'cash':'instapay',receiptNumber:`R-${apt.id}-${i+1}`,notes:i%2?'سداد اشتراك الصيانة':'',recordedAt:'2026-12-01T12:00:00Z'})));
 return village?apartments.flatMap(apt=>Array.from({length:12},(_,i)=>({id:`receipt-${apt.id}-${i}`,apartmentId:apt.id,buildingId:'fixture',unitNumber:apt.unitNumber,residentName:apt.residentName,amount:1000,date:'2026-12-01',month:'2026-12',method:'cash',recordedAt:'2026-12-01T12:00:00Z'}))):[];
});
 const [first,setFirst]=useState(false),[second,setSecond]=useState(false);
 return <><nav><button onClick={()=>setVisible(v=>!v)}>تبديل الشاشة</button><button onClick={()=>{setFirst(true);setSecond(true);}}>فتح قفلين</button><button onClick={()=>setFirst(false)}>إغلاق الأول</button><button onClick={()=>setSecond(false)}>إغلاق الثاني</button></nav><Lock active={first}/><Lock active={second}/>{visible&&<div style={{transform:"translateY(0)"}}><CollectionsView currentBuilding={building} apartments={units} payments={payments} role={new URLSearchParams(location.search).get('role')==='owner'?'owner':'manager'} onAddApartment={()=>{}} onUpdateApartment={(id,data)=>setUnits(items=>items.map(a=>a.id===id?{...a,...data}:a))} onSavePayment={async data=>{setPayments(p=>[...p,{...data,id:'saved',buildingId:'fixture',unitNumber:data.apartmentId,residentName:'ساكن تجريبي',recordedAt:new Date().toISOString()}]);return true;}} onEditPayment={async()=>true} auditLogs={auditLogs} onDeletePayment={id=>setPayments(items=>items.filter(payment=>payment.id!==id))}/></div>}</>;
}
createRoot(document.getElementById('root')!).render(<StrictMode><Fixture/></StrictMode>);
