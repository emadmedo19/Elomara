import { build } from 'esbuild';
import { mkdirSync, writeFileSync, readdirSync, copyFileSync, cpSync } from 'node:fs';
import { resolve, join } from 'node:path';
import { fileURLToPath } from 'node:url';
const output = resolve(process.argv[2] || '/tmp/elomara-membership-ui');
const root = fileURLToPath(new URL('../../', import.meta.url));
mkdirSync(output, { recursive: true });

await build({entryPoints:[join(root,'tests/browser/membership-fixture.tsx')],bundle:true,format:'esm',outfile:join(output,'check.js'),define:{'import.meta.env':'{}'},plugins:[{name:'synthetic-api-only',setup(b){
b.onResolve({filter:/^@capgo\/capacitor-printer$/},()=>({path:'printer',namespace:'printer-fixture'}));
b.onLoad({filter:/.*/,namespace:'printer-fixture'},()=>({contents:"export const Printer={printHtml:async(options)=>{window.printJobs??=[];window.printJobs.push(options)}};"}));
b.onResolve({filter:/^@capacitor\/app$/},()=>({path:'app',namespace:'fixture'}));
b.onResolve({filter:/lib\/supabase$/},()=>({path:'api',namespace:'fixture'}));b.onResolve({filter:/lib\/neon$/},()=>({path:'neon',namespace:'fixture'}));
b.onLoad({filter:/.*/,namespace:'fixture'},a=>({resolveDir:root,contents:a.path==='app'?`import { Capacitor } from '@capacitor/core';
if (new URLSearchParams(location.search).has('androidBack')) {
  Capacitor.getPlatform = () => 'android';
  window.nativeMinimizations = 0;
  window.nativeBack = () => {
    const backListeners = listeners.filter(l => l.name === 'backButton');
    if (backListeners.length !== 1) throw new Error('Expected one Android Back listener, got ' + backListeners.length);
    backListeners[0].cb({ canGoBack: history.length > 1 });
  };
}
const listeners=[];window.nativeResume=()=>listeners.filter(l=>l.name==='appStateChange').forEach(l=>l.cb({isActive:true}));export const App={minimizeApp:async()=>{window.nativeMinimizations++},getLaunchUrl:async()=>({}),addListener:async(name,cb)=>{const l={name,cb};listeners.push(l);return{remove:async()=>{const i=listeners.indexOf(l);if(i>=0)listeners.splice(i,1)}}}};`:a.path==='neon'?`export const isNeonBackend=true;export const neonEmailRequest=async()=>({});export const startNeonGoogleSignIn=async()=>{};export const updateNeonBuilding=async()=>{};const invoke=async(name,args)=>{const r=await window.fixtureRpc(name,args);if(r.error)throw new Error(r.error.message);return r.data;};export const saveNeonHistoricalMonthlyAllocations=(id,allocations)=>invoke('save_historical_monthly_allocations',{p_building_id:id,p_allocations:allocations});export const fetchNeonPaymentReceipt=(id)=>invoke('get_payment_receipt',{p_payment_id:id});export const completeNeonBuildingSetup=(request,details,history,id)=>invoke('complete_guided_building_setup',{p_request_id:request,p_details:details,p_history:history,p_building_id:id});export const saveNeonBuildingManagement=(id,details,finance)=>invoke('save_building_management',{p_building_id:id,p_details:details,p_finance:finance});export const createNeonBuildingWithFinances=(details,finance)=>invoke('create_manager_building_with_finances',{p_details:details,p_finance:finance});`:`
const scenario=new URLSearchParams(location.search).get('scenario');
const residentFixture=['tour-resident','feedback-resident','payment-destinations','historical-resident'].includes(scenario);
const params=new URLSearchParams(location.search);
const user={id:'manager',created_at:params.has('guide')||params.has('new')?new Date().toISOString():'2026-11-01T00:00:00Z',email:'fixture@example.invalid',user_metadata:{}};
const state=window.mock={fixture:'elomara-membership-fixture-v1',created:false,staleReads:['error','switch'].includes(scenario)?100:2,calls:0,reads:0,currentUser:scenario==='signup'?null:user,lateRead:false,building:null,apartments:[],emit(){}};

if(['review-manager','payment-filter-manager','historical-manager','platform-admin'].includes(scenario)) {
 state.created=true;state.staleReads=0;
 state.building={id:'new-building',name:'عمارة الاختبار',address:'',total_units:14,total_floors:4,balance:100,opening_balance:100,monthly_target:14000,reserve_fund:0,manager_name:'مدير الاختبار',manager_phone:''};
 state.apartments=Array.from({length:14},(_,i)=>({id:'apt-'+(i+1),building_id:'new-building',unit_number:String(i+1),floor:Math.floor(i/4)+1,resident_name:'ساكن '+(i+1),resident_phone:'',is_owner:true,monthly_fee:1000,payment_status:'pending',overdue_months:i===0?3:0,paid_amount:0,credit_balance:0}));
 state.entities={payments:[],expenses:[],financial_audit_log:[],maintenance_tickets:[{id:'ticket',building_id:'new-building',apartment_id:'apt-1',unit_number:'1',resident_name:'ساكن 1',title:'عطل المصعد',description:'بلاغ اختبار',category:'مصاعد',urgency:'عاجل',status:'جديد',created_at:new Date().toISOString()}],facility_bookings:[{id:'booking',building_id:'new-building',apartment_id:'apt-1',unit_number:'1',resident_name:'ساكن 1',facility:'الروف',booking_date:'2026-11-20',time_slot:'5-7',status:'قيد المراجعة'}]};
}
if(new URLSearchParams(location.search).has('announcement-images')) {
 const buildingId=residentFixture?'resident-building':'new-building';
 const image='data:image/gif;base64,R0lGODlhAQABAAD/ACwAAAAAAQABAAACADs=';
 state.entities??={};
 state.entities.announcements=[
   {id:'image-a',building_id:buildingId,title:'إعلان مصور',content:'تجربة تحميل الصور',created_at:'2026-12-01',image_url:image,image_version:'v1'},
   {id:'text-only',building_id:buildingId,title:'إعلان نصي',content:'نص',created_at:'2026-11-01',image_url:null,image_version:null},
   {id:'other-building',building_id:'another-property',title:'إعلان خاص',image_url:image,image_version:'v1'},
 ];
}
if(scenario==='historical-manager') {
 const now=new Date(new Date().toLocaleString('en-US',{timeZone:'Africa/Cairo'}));
 const month=(offset)=>new Date(Date.UTC(now.getFullYear(),now.getMonth()+offset,1)).toISOString().slice(0,10);
 state.historyMonth=month;state.building.collection_start_month=month(-2);
 state.building.historical_expenses_total=10000;state.building.historical_exceptional_collections_total=12000;state.building.balance=5850;state.building.opening_balance=5600;state.building.historical_adjustment_applied=5500;state.building.historical_monthly_collections_total=3500;state.building.total_units=2;
 state.apartments=state.apartments.slice(0,2);state.apartments[0].overdue_months=0;state.apartments[0].unit_number='10';state.apartments[1].unit_number='2';state.apartments[1].monthly_fee=2000;
 state.entities.historical_monthly_allocations=[{building_id:'new-building',apartment_id:'apt-1',month:month(-2),amount:1000},{building_id:'new-building',apartment_id:'apt-1',month:month(-1),amount:500},{building_id:'new-building',apartment_id:'apt-2',month:month(-2),amount:2000}];
 if(new URLSearchParams(location.search).has('history-gap'))state.entities.historical_monthly_allocations[1].month=month(0);
 state.entities.payments=[{id:'real-receipt',building_id:'new-building',apartment_id:'apt-1',unit_number:'10',resident_name:'ساكن 1',amount:300,payment_date:month(0),month:month(0).slice(0,7),method:'نقدي',payment_type:'monthly'}];
 state.entities.expenses=[{id:'real-expense',building_id:'new-building',title:'فاتورة فعلية',category:'كهرباء',amount:50,expense_date:month(0)}];
 if(new URLSearchParams(location.search).has('opening-deficit')){Object.assign(state.building,{balance:0,opening_balance:0,historical_adjustment_applied:0,historical_monthly_collections_total:0,collection_start_month:month(0),historical_expenses_total:0,historical_exceptional_collections_total:0});state.entities.historical_monthly_allocations=[];state.entities.payments=[];state.entities.expenses=[];}
}
if(new URLSearchParams(location.search).has('equal-distribution')){state.apartments=Array.from({length:15},(_,i)=>({id:'apt-'+(i+1),building_id:'new-building',unit_number:String(i+1),floor:1,resident_name:'',monthly_fee:1000,payment_status:'pending',overdue_months:0,paid_amount:0,credit_balance:0}));Object.assign(state.building,{total_units:15,monthly_target:200,collection_start_month:'2025-01-01'});}
if(new URLSearchParams(location.search).has('report-import')){
 Object.assign(state.building,{total_units:14,balance:10486,opening_balance:10486,opening_cash_includes_history:true,historical_adjustment_applied:6231,historical_monthly_collections_total:15400,historical_exceptional_collections_total:67100,historical_expenses_total:76269,collection_start_month:'2025-01-01',monthly_target:100});
 state.apartments=Array.from({length:14},(_,i)=>({id:'apt-'+(i+1),building_id:'new-building',unit_number:String(i+1),floor:1,resident_name:'ساكن '+(i+1),resident_phone:'',monthly_fee:100,payment_status:'pending',overdue_months:0,paid_amount:0,credit_balance:0}));state.entities.payments=[];state.entities.historical_monthly_allocations=[];state.entities.expenses=[];
 for(let i=0;i<14;i++){const a=state.apartments[i];for(let m=1;m<=11;m++)state.entities.historical_monthly_allocations.push({building_id:'new-building',apartment_id:a.id,month:'2025-'+String(m).padStart(2,'0')+'-01',amount:100});state.entities.payments.push({id:'charge-'+a.id,building_id:'new-building',apartment_id:a.id,unit_number:a.unit_number,payment_type:'exceptional',is_assessment:true,amount:6000,payment_date:'2025-11-01',month:'تحصيل استثنائي'});const paid=i<11?6000:i===11?1100:0;if(paid)state.entities.payments.push({id:'opening-'+a.id,building_id:'new-building',apartment_id:a.id,unit_number:a.unit_number,resident_name:a.resident_name,payment_type:'exceptional',is_opening_entry:true,exceptional_charge_id:'charge-'+a.id,amount:paid,payment_date:'2025-11-01',month:'تحصيل استثنائي',method:'رصيد افتتاحي سابق'});}
}
if(new URLSearchParams(location.search).has('report-new')){const date=state.historyMonth(0);state.entities.payments.push({id:'new-receipt',building_id:'new-building',apartment_id:'apt-1',unit_number:'1',amount:350.25,payment_date:date,month:date.slice(0,7),payment_type:'monthly',method:'نقدي'});state.entities.expenses.push({id:'new-expense',building_id:'new-building',title:'صيانة جديدة',category:'صيانة عامة',amount:50.25,expense_date:date});state.building.balance+=300;}
if(scenario==='historical-resident') {
 const now=new Date(new Date().toLocaleString('en-US',{timeZone:'Africa/Cairo'}));
 const month=(offset)=>new Date(Date.UTC(now.getFullYear(),now.getMonth()+offset,1)).toISOString().slice(0,10);
 state.residentBuilding={id:'resident-building',name:'عمارة الاختبار',balance:5850,collection_start_month:month(-2)};
 state.residentApartment={id:'resident-apartment',unit_number:'10',monthly_fee:1000,overdue_months:0};
 state.entities={payments:[{id:'real',building_id:'resident-building',apartment_id:'resident-apartment',amount:300,payment_date:month(0),month:month(0).slice(0,7),method:'نقدي',payment_type:'monthly'}],historical_monthly_allocations:[{building_id:'resident-building',apartment_id:'resident-apartment',month:month(-2),amount:1000},{building_id:'resident-building',apartment_id:'resident-apartment',month:month(-1),amount:500},{building_id:'resident-building',apartment_id:'other-apartment',month:month(-2),amount:2000}]};
}
if(scenario==='payment-filter-manager') {
 state.apartments[3].overdue_months=4;state.apartments[4].overdue_months=3;state.apartments[5].monthly_fee=0;
 state.apartments[2].payment_status='paid';
 state.entities.payments=[[0,3000],[1,1500],[3,2000],[4,1000]].map(([index,amount])=>({id:'seed-'+index,building_id:'new-building',apartment_id:'apt-'+(index+1),unit_number:String(index+1),resident_name:'ساكن '+(index+1),amount,payment_date:'2026-11-14',month:'نوفمبر ٢٠٢٦',method:'نقدي',payment_type:'monthly',recorded_at:new Date().toISOString()}));
 state.entities.payments.push({id:'charge',building_id:'new-building',apartment_id:'apt-2',unit_number:'2',resident_name:'ساكن 2',amount:5000,payment_date:'2026-11-14',month:'نوفمبر ٢٠٢٦',method:'',payment_type:'exceptional',is_assessment:true});
}
function applyUnifiedFinance(b,f){if(!f)return;const oldApplied=Number(b.historical_adjustment_applied||0);const oldBase=b.opening_balance==null?null:Number(b.opening_balance)-oldApplied;const baseDelta=oldBase===null?(f.openingAlreadyIncluded?0:f.baseOpening):f.baseOpening-oldBase;const wanted=Number(b.historical_monthly_collections_total||0)+f.exceptional-f.expenses;Object.assign(b,{balance:b.balance+baseDelta+wanted-oldApplied,opening_balance:f.baseOpening+wanted,reserve_fund:f.reserve,historical_adjustment_applied:wanted,historical_expenses_total:f.expenses,historical_exceptional_collections_total:f.exceptional,collection_start_month:f.startMonth?f.startMonth+'-01':null});}
const row=(pending=false,id='manager')=>({id,full_name:'Fixture',role:residentFixture?'tenant':pending||state.forcePending?'pending':'building_admin',approved:!(pending||state.forcePending),building_id:residentFixture?'resident-building':state.created&&!pending?'new-building':null,apartment_id:residentFixture?'resident-apartment':null,disabled_at:null,updated_at:'2026-11-10'});
function query(table,authoritative=false){let single=false,filters={},excluded={},memberships={},inserting=null,updating=null,deleting=false,conflictKeys=[],selected='';const q={upsert(value,{onConflict}){inserting=value;conflictKeys=onConflict.split(',');return q},update(value){updating=value;return q},delete(){deleting=true;return q},insert(value){inserting=value;return q},select(columns){selected=columns;return q},eq(k,v){filters[k]=v;return q},neq(k,v){excluded[k]=v;return q},in(k,values){if(table==='announcements')memberships[k]=values;return q},order(){return q},is(){return q},limit(){return q},abortSignal(){return q},maybeSingle(){single=true;return q},single(){single=true;return q},then(resolve,reject){let result;
if(table==='announcements'&&selected==='image_url'){
 (state.imageRequests??=[]).push({...filters});
}

if(state.entities && table in state.entities){
 if(state.failReads?.includes(table))return Promise.resolve({data:null,error:{message:'Offline fixture'}}).then(resolve,reject);
 let rows=state.entities[table].filter(row=>Object.entries(filters).every(([k,v])=>row[k]===v)&&Object.entries(excluded).every(([k,v])=>row[k]!==v)&&Object.entries(memberships).every(([k,values])=>values.includes(row[k])));
 if(inserting){const existing=conflictKeys.length&&state.entities[table].find(row=>conflictKeys.every(key=>row[key]===inserting[key]));const row=existing?Object.assign(existing,inserting):{...inserting,id:'insert-'+Date.now(),created_at:new Date().toISOString()};if(!existing)state.entities[table].push(row);rows=[row];}
 if(updating){rows.forEach(row=>Object.assign(row,updating));}
 if(deleting){state.entities[table]=state.entities[table].filter(row=>!rows.includes(row));}
 return Promise.resolve({data:single?rows[0]||null:rows,error:null}).then(resolve,reject);
}
if(state.failReads?.includes(table))return Promise.resolve({data:null,error:{message:'Offline fixture'}}).then(resolve,reject);
if(inserting&&table==='maintenance_tickets'){state.ticketAttempts=(state.ticketAttempts||0)+1;if(!state.ticketFail){state.ticketCount=(state.ticketCount||0)+1;state.lastTicket=inserting}return Promise.resolve({data:null,error:state.ticketFail?{message:'Fixture request failed'}:null}).then(resolve,reject);}
if(scenario==='feedback-resident'&&table==='building_polls')return Promise.resolve({data:[{id:'poll',building_id:'resident-building',question:'هل توافق على تحسين المدخل؟',description:'',starts_at:'2026-01-01',ends_at:'2030-12-01',status:'active',show_results_before_close:false,created_at:'2026-01-01'}],error:null}).then(resolve,reject);
if(scenario==='feedback-resident'&&table==='building_poll_options')return Promise.resolve({data:[{id:'yes',poll_id:'poll',label:'موافق',sort_order:0},{id:'no',poll_id:'poll',label:'غير موافق',sort_order:1}],error:null}).then(resolve,reject);
if(scenario==='feedback-resident'&&table==='maintenance_tickets')return Promise.resolve({data:state.ticketCount?[{...state.lastTicket,id:'ticket',created_at:new Date().toISOString()}]:[],error:null}).then(resolve,reject);
if(table==='profiles'){state.reads++;if(!authoritative){state.profileGets=(state.profileGets||0)+1;if(state.badProfileGet)return Promise.resolve({data:row(true),error:null}).then(resolve,reject)}else{state.membershipRpcs=(state.membershipRpcs||0)+1;if(state.membershipMissing)return Promise.resolve({data:null,error:null}).then(resolve,reject);if(state.membershipFault)return Promise.resolve({data:null,error:{message:'Profile offline'}}).then(resolve,reject)}if(['hang','switch-inflight'].includes(scenario)&&state.created&&!state.unhang&&filters.id==='manager')return new Promise(()=>{}).then(resolve,reject);const id=filters.id||state.currentUser.id;if(id!=='manager')result={data:row(true,id),error:null};else if(state.lateRead){state.lateRead=false;return new Promise(r=>setTimeout(()=>r({data:row(true),error:null}),180)).then(resolve,reject)}else if(state.created&&state.staleReads>0){state.staleReads--;result={data:row(true),error:null}}else result={data:row(scenario==='pending'&&!state.created),error:null};}
else if(residentFixture&&single&&table==='apartments')result={data:{id:'resident-apartment',unit_number:'1',monthly_fee:1000,...state.residentApartment},error:null};
else if(residentFixture&&single&&table==='buildings')result={data:{id:'resident-building',name:'عمارة تجريبية',total_units:14,balance:0,property_kind:new URLSearchParams(location.search).get('property')||undefined,...state.residentBuilding},error:null};
else result={data:table==='apartments'?state.apartments:table==='buildings'?(single?state.building:state.building?[state.building]:[]):single?null:[],error:null,count:0};return Promise.resolve(result).then(resolve,reject)}};return q}
export const supabase={from:query,auth:{
async signUp(args){state.signup=args;await new Promise(r=>setTimeout(r,80));return{data:{session:null},error:null}},
async resend(args){state.resend=args;return{error:null}},
async verifyOtp(args){state.verify=args;await new Promise(r=>setTimeout(r,80));return{data:{session:null},error:!args.email||!args.token?new Error('Missing email or token'):args.token==='000000'?new Error('Invalid OTP'):null}},
async signInWithPassword(args){state.signin=args;await new Promise(r=>setTimeout(r,80));return{data:{session:null},error:null}},
onAuthStateChange(cb){state.emit=(event,who=state.currentUser)=>{state.currentUser=who;cb(event,who?{user:who}:null)};return{data:{subscription:{unsubscribe(){}}}}},async getSession(){return{data:{session:state.currentUser?{user:state.currentUser}:null}}},async refreshSession(){state.refreshes=(state.refreshes||0)+1;await new Promise(r=>setTimeout(r,40));if(state.sessionRefreshFail)return{data:{session:null},error:{message:'Session offline'}};state.emit('TOKEN_REFRESHED');return{data:{session:{user:state.currentUser}},error:null}},async signOut(){state.emit('SIGNED_OUT',null);return{error:null}}},channel(){const q={on(){return q},subscribe(){return q}};return q},removeChannel(){},functions:{async invoke(name,options){if(name==='gemini-chat'){state.chatRequest=options.body;return{data:{text:'إجابة تجريبية من بيانات العمارة'},error:null}}if(name==='get-building-payment-methods')return{data:state.paymentResponse||{building_id:'resident-building',methods:scenario==='payment-destinations'?[{name:'إنستا باي',account:'building@instapay'},{name:'محفظة إلكترونية',account:'01001234567'}]:[]},error:null};return{data:{},error:null}}},rpc(name,args){(state.rpcCalls||=[]).push({name,args});
if(scenario==='platform-admin'){
 if(name==='platform_subscription_admin'){
  if((args&&args.p_action)==='summary')return Promise.resolve({data:{buildings:3,trial:2,active:1,vip:0,codes_available:2,codes_used:1},error:null});
  return Promise.resolve({data:[],error:null});}
 if(name==='get_building_subscription'){
  if(args&&args.p_building_id)return Promise.resolve({data:{status:'trial',plan:null,trial_ends_at:'2027-01-01',paid_through:null,days_remaining:12},error:null});
  return Promise.resolve({data:{buildings:[{id:'b1',name:'برج الفتوح',status:'trial',plan:null,trial_ends_at:'2026-12-29',paid_through:null},{id:'b2',name:'الحاج محمد',status:'active',plan:'monthly',trial_ends_at:null,paid_through:'2027-02-01'},{id:'b3',name:'لفلف',status:'trial',plan:null,trial_ends_at:'2027-01-01',paid_through:null}]},error:null});}
 if(name==='platform_list_accounts')return Promise.resolve({data:[
  {user_id:'u1',email:'manager@example.invalid',phone:null,full_name:'مدير برج الفتوح',role:'building_admin',approved:true,building_id:'b1',apartment_id:null,registered_at:'2026-11-01T00:00:00Z',disabled_at:null,is_self:false,is_platform_owner:false},
  {user_id:'u2',email:'tenant@example.invalid',phone:'01000000000',full_name:'ساكن 2',role:'tenant',approved:true,building_id:'b1',apartment_id:'apt-1',registered_at:'2026-11-05T00:00:00Z',disabled_at:null,is_self:false,is_platform_owner:false},
  {user_id:'u3',email:'pending@example.invalid',phone:null,full_name:'',role:'pending',approved:false,building_id:null,apartment_id:null,registered_at:'2026-12-01T00:00:00Z',disabled_at:null,is_self:true,is_platform_owner:true}],error:null});
 if(name==='platform_delete_building')return Promise.resolve({data:{deleted:true,building_name:'برج الفتوح',account_deleted:false,account_kept:true},error:null});
 if(name==='platform_delete_account')return Promise.resolve({data:{deleted:true},error:null});
}
if(scenario==='feedback-resident'&&name==='get_building_poll_results')return Promise.resolve({data:{has_voted:!!state.voteCount,is_closed:false,results_visible:false,participants_count:null,targeted_count:null,non_participants_count:null,turnout_percentage:null,options:null},error:null});
if(scenario==='feedback-resident'&&name==='cast_building_poll_vote'){state.voteAttempts=(state.voteAttempts||0)+1;if(!state.voteFail)state.voteCount=(state.voteCount||0)+1;return Promise.resolve({data:null,error:state.voteFail?{message:'Fixture vote failed'}:null});}
if(name==='get_building_financial_summary'&&scenario==='historical-resident')return Promise.resolve({data:{total_collected:15800,total_expenses:10050,outstanding_amount:1200,treasury_balance:5850,apartments:[{unit_number:'10',total_paid:1800,remaining:1200,status:'partial'}],historical_monthly_collections:3500,historical_exceptional_collections:12000,historical_expenses:10000},error:null});
if(name==='get_payment_receipt'){
 const pay=state.entities?.payments?.find(p=>p.id===args.p_payment_id)||state.residentPayments?.find(p=>p.id===args.p_payment_id);
 if(state.receiptFail||!pay||(residentFixture&&pay.apartment_id!=='resident-apartment')||pay.is_assessment||pay.is_opening_entry)return Promise.resolve({data:null,error:{message:'الإيصال غير متاح أو غير مصرح بعرضه'}});
 const result={id:pay.id,reference:'PAY-'+pay.id,receiptNumber:pay.receipt_number||'PAY-'+pay.id,buildingId:pay.building_id||'resident-building',buildingName:state.building?.name||state.residentBuilding?.name||'عمارة تجريبية',buildingAddress:'عنوان العمارة',apartmentId:pay.apartment_id||'resident-apartment',unitNumber:pay.unit_number||state.residentApartment?.unit_number||'1',residentName:pay.resident_name||'ساكن الشقة',amount:pay.amount,paymentDate:pay.payment_date,period:pay.month,method:pay.method||'نقدي',notes:pay.notes||'',paymentType:pay.payment_type||'monthly',description:pay.payment_type==='exceptional'?'صيانة أسانسير':'اشتراك الصيانة الشهري',recordedAt:pay.recorded_at||pay.payment_date};
 if(state.receiptPending)return new Promise(resolve=>state.finishReceipt=()=>resolve({data:result,error:null}));return Promise.resolve({data:result,error:null});
}
if(name==='complete_guided_building_setup'){
 state.guidedCalls??=[];state.guidedCalls.push(args);if(state.guidedFail)return Promise.resolve({data:null,error:{message:'تعذر تأكيد حفظ الحسابات'}});
 if(state.guidedDone)return Promise.resolve({data:state.building,error:null});
 const run=()=>{const d=args.p_details,h=args.p_history;state.created=true;state.calls++;state.guidedDone=true;
 state.building={id:args.p_building_id||'new-building',name:d.name,address:d.address,total_units:d.totalUnits,total_floors:d.totalFloors,monthly_target:d.monthlyTarget,balance:h.cash,opening_balance:h.cash,reserve_fund:h.reserve,opening_cash_includes_history:true,collection_start_month:h.startMonth+'-01',historical_monthly_collections_total:h.units.reduce((n,u)=>n+u.monthlyPaid,0),historical_exceptional_collections_total:h.units.reduce((n,u)=>n+u.exceptionalPaid,0),historical_expenses_total:h.expenses};
 state.building.historical_adjustment_applied=state.building.historical_monthly_collections_total+state.building.historical_exceptional_collections_total-h.expenses;
 state.apartments=h.units.map((u,i)=>({id:'apt-'+(i+1),building_id:state.building.id,unit_number:u.unitNumber,resident_name:u.residentName||'',monthly_fee:d.monthlyTarget,floor:1,paid_amount:u.monthlyPaid+u.exceptionalPaid,credit_balance:0,payment_status:'pending',overdue_months:0}));
 state.entities??={};state.entities.payments=[];state.entities.historical_monthly_allocations=[];state.entities.expenses=[];
 for(let i=0;i<h.units.length;i++){const u=h.units[i],a=state.apartments[i];let remaining=u.monthlyPaid;const date=new Date(h.startMonth+'-01T00:00:00Z');while(remaining>0){const paid=Math.min(d.monthlyTarget,remaining);state.entities.historical_monthly_allocations.push({building_id:state.building.id,apartment_id:a.id,month:date.toISOString().slice(0,10),amount:paid});remaining-=paid;date.setUTCMonth(date.getUTCMonth()+1)}if(h.exceptionalPerUnit>0){state.entities.payments.push({id:'charge-'+a.id,building_id:state.building.id,apartment_id:a.id,unit_number:a.unit_number,amount:h.exceptionalPerUnit,payment_type:'exceptional',is_assessment:true,month:h.endMonth,payment_date:h.endMonth+'-01'});if(u.exceptionalPaid>0)state.entities.payments.push({id:'opening-'+a.id,building_id:state.building.id,apartment_id:a.id,unit_number:a.unit_number,amount:u.exceptionalPaid,payment_type:'exceptional',is_assessment:false,is_opening_entry:true,exceptional_charge_id:'charge-'+a.id,month:h.endMonth,payment_date:h.endMonth+'-01'})}}
 return {data:state.building,error:null};};
 if(state.guidedPending)return new Promise(resolve=>state.finishGuided=()=>resolve(run()));return Promise.resolve(run());
}
if(name==='save_building_management'){
 const run=()=>{if(state.financeSaveFail)return {data:null,error:{message:'تعذر حفظ أرصدة العمارة التجريبية'}};
 if(args.p_finance&&args.p_finance.expected.balance!==state.building.balance)return {data:null,error:{message:'تغيرت أرصدة العمارة منذ فتح الصفحة. أعد تحميل الأرصدة.'}};
 const d=args.p_details;if(d.applyMonthlyFeeToAll)for(const a of state.apartments)a.monthly_fee=d.monthlyTarget;Object.assign(state.building,{name:d.name,address:d.address,total_units:d.totalUnits,total_floors:d.totalFloors,monthly_target:d.monthlyTarget,manager_name:d.managerName||'',manager_phone:d.managerPhone||''});applyUnifiedFinance(state.building,args.p_finance);return {data:{...state.building},error:null};};
 if(state.financeSavePending)return new Promise(resolve=>state.finishFinanceSave=()=>resolve(run()));return Promise.resolve(run());
}
if(name==='save_building_historical_settings_v3'&&scenario==='historical-manager') {
 const delta=Number(args.p_exceptional_collections)-Number(args.p_expenses)-(state.building.historical_exceptional_collections_total-state.building.historical_expenses_total);
 Object.assign(state.building,{balance:state.building.balance+delta,collection_start_month:args.p_start_month?args.p_start_month+'-01':null,historical_expenses_total:args.p_expenses,historical_exceptional_collections_total:args.p_exceptional_collections});
 return Promise.resolve({data:null,error:null});
}
if(name==='save_historical_monthly_allocations'&&scenario==='historical-manager') {
 const run=()=>{if(state.historySaveFail)return {data:null,error:{message:'تعذر حفظ التوزيع التجريبي'}};
 const previous=state.entities.historical_monthly_allocations.reduce((n,r)=>n+Math.round(Number(r.amount)*100),0)/100;
 state.entities.historical_monthly_allocations=args.p_allocations.map(r=>({building_id:args.p_building_id,apartment_id:r.apartmentId,month:r.month,amount:r.amount}));
 const total=args.p_allocations.reduce((n,r)=>n+Math.round(Number(r.amount)*100),0)/100,delta=total-previous;state.building.balance+=delta;state.building.opening_balance=Number(state.building.opening_balance||0)+delta;state.building.historical_monthly_collections_total=total;state.building.historical_adjustment_applied=total+Number(state.building.historical_exceptional_collections_total||0)-Number(state.building.historical_expenses_total||0);
 return {data:null,error:null};};
 if(state.historySavePending)return new Promise(resolve=>state.finishHistorySave=()=>resolve(run()));
 return Promise.resolve(run());
}
if(name==='mutate_financial_entry'&&state.entities){
 const run=()=>{if(state.failFinancial)return Promise.resolve({data:null,error:{message:'تعذر الحفظ التجريبي'}});
 const{p_kind:kind,p_action:action,p_values:v,p_entry_id:id}=args;const table=kind==='payment'?'payments':'expenses';const rows=state.entities[table];const old=rows.find(x=>x.id===id);const sign=kind==='payment'?1:-1;
 let entry=null;if(action!=='delete'){entry=kind==='payment'?{...old,id:id||'pay-'+Date.now(),building_id:'new-building',apartment_id:v.apartmentId||old?.apartment_id,unit_number:'1',resident_name:'ساكن 1',amount:v.amount,payment_date:v.date,month:v.month,method:v.method,payment_type:'monthly',recorded_at:new Date().toISOString()}:{...old,id:id||'exp-'+Date.now(),building_id:'new-building',title:v.title,category:v.category,amount:v.amount,expense_date:v.date,vendor:v.vendor};}
 state.building.balance+=sign*((entry?.amount||0)-(old?.amount||0));state.entities[table]=rows.filter(x=>x.id!==id);if(entry)state.entities[table].push(entry);
 const apt=state.apartments.find(a=>a.id===(entry?.apartment_id||old?.apartment_id));if(apt){apt.paid_amount=state.entities.payments.filter(x=>x.apartment_id===apt.id).reduce((n,p)=>n+p.amount,0);apt.credit_balance=Math.max(0,apt.paid_amount-apt.monthly_fee*Math.max(apt.overdue_months,1));apt.payment_status=apt.paid_amount>=apt.monthly_fee*Math.max(apt.overdue_months,1)?'paid':'pending';}
 state.entities.financial_audit_log.unshift({id:'audit-'+Date.now(),building_id:'new-building',entity_type:kind,entity_id:entry?.id||id,unit_number:entry?.unit_number||v.title||'',action:action==='create'?'create':action,previous_data:old,new_data:entry,performed_by_name:'مدير الاختبار',created_at:new Date().toISOString()});
 return Promise.resolve({data:{entry,apartment:apt||null,balance:state.building.balance},error:null});};
 if(state.delayFinancial)return new Promise(resolve=>state.finishFinancial=()=>run().then(resolve));return run();
}
if(name==='update_service_request'&&state.entities){const table=args.p_kind==='ticket'?'maintenance_tickets':'facility_bookings';const row=state.entities[table].find(x=>x.id===args.p_id);Object.assign(row,{status:args.p_status,manager_note:args.p_note,updated_at:new Date().toISOString()});return Promise.resolve({data:{...row},error:null});}
if(name==='get_current_membership')return query('profiles',true).eq('id',state.currentUser.id).maybeSingle();return(async()=>{if(name==='create_manager_building'||name==='create_manager_building_with_finances'||name==='create_building_with_opening_balance'){state.calls++;if(['race','early-race'].includes(scenario)){state.lateRead=true;state.emit('TOKEN_REFRESHED');await new Promise(r=>setTimeout(r,scenario==='early-race'?250:35))}state.created=true;const d=args.p_details||{name:args.building_name,address:args.building_address,totalUnits:args.units_count,totalFloors:args.floors_count};state.building={id:'new-building',name:d.name,address:d.address,total_units:d.totalUnits,total_floors:d.totalFloors,balance:0,opening_balance:0,historical_adjustment_applied:0,historical_monthly_collections_total:0,monthly_target:d.monthlyTarget||0,reserve_fund:d.reserveFund||0,manager_name:d.managerName||'',manager_phone:d.managerPhone||''};state.apartments=Array.from({length:Number(d.totalUnits||0)},(_,i)=>({id:'apt-'+(i+1),building_id:'new-building',unit_number:String(i+1),floor:[1,1,1,1,2,2,2,2,3,3,3,4,4,4][i]||1,resident_name:'',resident_phone:'',is_owner:false,monthly_fee:0,payment_status:'pending',overdue_months:0,paid_amount:0,credit_balance:0}));applyUnifiedFinance(state.building,args.p_finance);return{data:['create_manager_building','create_manager_building_with_finances'].includes(name)?state.building:'new-building',error:null}}return{data:null,error:null}})()}};
window.fixtureRpc=(name,args)=>supabase.rpc(name,args);
`}))
}}]});

for (const path of ['splash-hq','icon.png','brand-lockup.png','brand-lockup-dark.png']) cpSync(join(root,'public',path),join(output,path),{recursive:true});
const assets=join(root,'dist/assets');
copyFileSync(join(assets,readdirSync(assets).find(n=>n.startsWith('index-')&&n.endsWith('.css'))),join(output,'check.css'));
writeFileSync(join(output,'index.html'), '<html dir="rtl" data-appearance="light"><meta name="viewport" content="width=device-width, initial-scale=1"><link rel="stylesheet" href="/check.css"><div id="root"></div><script>if(new URLSearchParams(location.search).has("guide")&&!sessionStorage.getItem("guide-opened")){sessionStorage.setItem("guide-opened","1");let tries=0,fired=false;const fire=()=>{if(fired||++tries>24)return;if(document.querySelector("[data-app-tour]")){fired=true;return}window.dispatchEvent(new Event("elomara:open-tour"));setTimeout(fire,250)};setTimeout(fire,300)}</script><script type="module" src="/check.js"></script></html>');
console.log('Synthetic membership fixture built at '+output);
