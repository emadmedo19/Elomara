import React, { StrictMode, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { CollectionsView } from '../../src/components/CollectionsView';
import { useBodyScrollLock } from '../../src/hooks/useBodyScrollLock';
import type { Apartment, Building, Payment } from '../../src/types';
const count = new URLSearchParams(location.search).get('count') === '365' ? 365 : 14;
const village = count === 365;
const building: Building = {id:'fixture',name:village?'قرية اختبار':'اختبار النوافذ',propertyKind:village?'village':'building',address:'',totalUnits:count,balance:0,monthlyTarget:count*1000,reserveFund:0,managerName:'',managerPhone:''};
const apartments: Apartment[] = Array.from({length:count},(_,i)=>({id:String(i+1),buildingId:'fixture',unitNumber:String(i+1),floor:1,residentName:'ساكن تجريبي',residentPhone:'',isOwner:true,monthlyFee:1000,status:'pending',overdueMonths:1}));
function Lock({active}:{active:boolean}){useBodyScrollLock(active);return null;}
function Fixture(){
 const [units,setUnits]=useState(apartments);const [visible,setVisible]=useState(true);
 const [payments,setPayments]=useState<Payment[]>(()=>village?apartments.flatMap(apt=>Array.from({length:12},(_,i)=>({id:`receipt-${apt.id}-${i}`,apartmentId:apt.id,buildingId:'fixture',unitNumber:apt.unitNumber,residentName:apt.residentName,amount:1000,date:'2026-12-01',month:'2026-12',method:'cash',recordedAt:'2026-12-01T12:00:00Z'}))):[]);
 const [first,setFirst]=useState(false),[second,setSecond]=useState(false);
 return <><nav><button onClick={()=>setVisible(v=>!v)}>تبديل الشاشة</button><button onClick={()=>{setFirst(true);setSecond(true);}}>فتح قفلين</button><button onClick={()=>setFirst(false)}>إغلاق الأول</button><button onClick={()=>setSecond(false)}>إغلاق الثاني</button></nav><Lock active={first}/><Lock active={second}/>{visible&&<div style={{transform:"translateY(0)"}}><CollectionsView currentBuilding={building} apartments={units} payments={payments} role={new URLSearchParams(location.search).get('role')==='owner'?'owner':'manager'} onAddApartment={()=>{}} onUpdateApartment={(id,data)=>setUnits(items=>items.map(a=>a.id===id?{...a,...data}:a))} onDeleteApartment={()=>{}} onSavePayment={async data=>{setPayments(p=>[...p,{...data,id:'saved',buildingId:'fixture',unitNumber:data.apartmentId,residentName:'ساكن تجريبي',recordedAt:new Date().toISOString()}]);return true;}} onEditPayment={async()=>true} onDeletePayment={id=>setPayments(items=>items.filter(payment=>payment.id!==id))}/></div>}</>;
}
createRoot(document.getElementById('root')!).render(<StrictMode><Fixture/></StrictMode>);
