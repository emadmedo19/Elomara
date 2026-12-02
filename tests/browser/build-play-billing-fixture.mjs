import {build} from 'esbuild';
import {mkdirSync,writeFileSync,readdirSync,copyFileSync} from 'node:fs';
const out=process.argv[2]||'/tmp/elomara-play-billing';mkdirSync(out,{recursive:true});
await build({stdin:{resolveDir:process.cwd(),loader:'tsx',contents:`import React from'react';import{createRoot}from'react-dom/client';import{MoreView}from'./src/components/MoreView';window.state={role:new URLSearchParams(location.search).get('role')||'admin',scenario:new URLSearchParams(location.search).get('scenario')||'normal',status:new URLSearchParams(location.search).get('status')||'trial',kind:new URLSearchParams(location.search).get('kind')||'building',purchases:[],calls:[]};function Fixture() {
 const [kind,setKind]=React.useState(window.state.kind);
 return <><label>عقار الاختبار<select value={kind} onChange={e=>{window.state.kind=e.target.value;setKind(e.target.value)}}>
 <option value="building">عمارة</option><option value="compound">كومباوند</option><option value="village">قرية</option>
 </select></label><MoreView key={kind} items={[]} buildingId={kind} propertyKind={kind} onBack={()=>{}} onOpenAppSettings={()=>{}} onSignOut={()=>{}}/></>;
}
createRoot(document.getElementById('root')).render(<Fixture/>);`},bundle:true,format:'esm',outfile:out+'/check.js',plugins:[{name:'fixture',setup(b){
 b.onResolve({filter:/services\/playBilling$/},()=>({path:'billing',namespace:'fixture'}));
 b.onResolve({filter:/lib\/supabase$/},()=>({path:'api',namespace:'fixture'}));
 b.onResolve({filter:/AppTour$/},()=>({path:'tour',namespace:'fixture'}));
 b.onResolve({filter:/AccountDeletionButton$/},()=>({path:'delete',namespace:'fixture'}));
 b.onResolve({filter:/^@capacitor\/(app|browser)$/},a=>({path:a.path,namespace:'fixture'}));
 b.onLoad({filter:/.*/,namespace:'fixture'},a=>({contents:a.path==='billing'?`
 export const playBillingUnavailableMessage=()=>window.state.scenario==='old-apk'?'حدّث التطبيق من Google Play؛ النسخة المثبّتة حاليًا لا تدعم شراء الاشتراكات.':null;export const PlayBilling={async catalog(){if(window.state.scenario==='empty')return{products:[]};return{products:[
  ['building','monthly','١٠٩٫٩٩ ج.م.'],['building','annual','٩٩٩٫٠٠ ج.م.'],
  ['compound','monthly','١٩٩٫٩٩ ج.م.'],['compound','annual','١٬٧٩٩٫٠٠ ج.م.'],
  ['village','monthly','٢٩٩٫٩٩ ج.م.'],['village','annual','٢٬٦٩٩٫٠٠ ج.م.'],
 ].map(([kind,basePlanId,price])=>{const productId='elomara_'+kind+'_'+basePlanId;return{productId,basePlanId,price,offerToken:productId}})}},async purchase(p){window.state.calls.push(p);return{purchases:[{token:'server-verified-token',pending:false}]}},async restore(){return{purchases:window.state.purchases}},async addListener(){return{async remove(){}}}};export async function billingRequest(buildingId,action,token){window.state.calls.push({buildingId,action,token});if(window.state.role!=='admin')throw Error('Administrator required');if(action==='context')return{available:window.state.scenario!=='disabled',accountId:'account',profileId:'building',productIds:['monthly','annual'].map(plan=>'elomara_'+window.state.kind+'_'+plan)};if(action==='verify'){window.state.status='active';return{verified:true}};return{ok:true}};`
 :a.path==='api'?`
 const codes=[{id:'abcd1234-legacy',code:null,created_at:'2026-11-21T10:00:00Z',status:'available'}];
 export const supabase={async rpc(name,args){
   if(name==='platform_subscription_admin'&&window.state.role==='owner'){
     if(args.p_action==='summary')return {data:{buildings:1,trial:1,active:0,vip:0,codes_available:codes.filter(code=>code.status==='available').length,codes_used:0}};
     if(args.p_action==='list')return {data:codes.map(code=>({...code}))};
     if(args.p_action==='generate'){
       const code={id:'efgh5678-new',code:'ELM-VIP-'+'B'.repeat(24),created_at:'2026-11-24T10:00:00Z',status:'available'};
       codes.unshift(code);
       return {data:code};
     }
     const index=codes.findIndex(code=>code.id===args.p_code_id);
     if(index>=0){
       if(args.p_action==='delete')codes.splice(index,1);
       else codes[index].status=args.p_action==='pause'?'paused':'available';
       return {data:{ok:true}};
     }
   }
   if(name==='get_building_subscription'&&window.state.role==='owner'&&!args.p_building_id)return {data:{buildings:[{id:'building',name:'عمارة الاختبار',status:'trial'}]}};
   if(name==='get_building_subscription'&&window.state.role==='admin')return {data:{status:window.state.status,trial_ends_at:'2026-11-27',days_remaining:14},error:null};
   if(name==='redeem_building_vip'){window.state.status='vip';return {data:{ok:true},error:null}};
   return {data:null,error:{message:'Forbidden'}};
 }};`
 :a.path==='tour'?`export const TourHelpButton=()=>null;`
 :a.path==='delete'?`export const AccountDeletionButton=()=>null;`
 :a.path.endsWith('/app')?`export const App={async addListener(){return{async remove(){}}}};`
 :`export const Browser={async open({url}){window.state.manageUrl=url}};`}));
}}]});
const css=readdirSync('dist/assets').find(n=>n.startsWith('index-')&&n.endsWith('.css'));copyFileSync('dist/assets/'+css,out+'/check.css');writeFileSync(out+'/index.html','<html dir="rtl"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><link rel="stylesheet" href="/check.css"><div id="root"></div><script type="module" src="/check.js"></script></html>');
