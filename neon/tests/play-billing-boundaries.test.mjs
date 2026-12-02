import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { createHash } from 'node:crypto';
import { createRequire } from 'node:module';
import { build } from 'esbuild';
import { fileURLToPath } from 'node:url';
const bundle=await build({entryPoints:[fileURLToPath(new URL('../functions/handlers/play-billing.ts',import.meta.url))],bundle:true,write:false,format:'cjs',platform:'node',plugins:[{name:'billing-fixtures',setup(b){
 b.onResolve({filter:/database\.mjs$/},()=>({path:'database',namespace:'fixture'}));
 b.onResolve({filter:/^jose$/},()=>({path:'jose',namespace:'fixture'}));
 b.onLoad({filter:/.*/,namespace:'fixture'},args=>({contents:args.path==='database'?`export const authenticatedUser=async h=>{if(h!=='Bearer valid')throw Error();return{id:'admin'}};export const pool={query:async(s,a)=>globalThis.fixture.query(s,a),connect:async()=>({query:async(s,a)=>globalThis.fixture.query(s,a),release(){}})};`:`export const importPKCS8=async()=>({});export class SignJWT{setProtectedHeader(){return this}setIssuer(){return this}setAudience(){return this}setIssuedAt(){return this}setExpirationTime(){return this}async sign(){return 'assertion'}};export const createRemoteJWKSet=()=>({});export const jwtVerify=async(token,keys,options)=>{globalThis.fixture.jwtOptions=options;if(globalThis.fixture.badJwt)throw Object.assign(Error(),globalThis.fixture.jwtError);return{payload:globalThis.fixture.claims}};`}));
}}]});
const hash=v=>createHash('sha256').update(v).digest('hex');
function setup(){const fixture={queries:[],member:true,kind:'building',catalogReady:true,badJwt:true,known:null,purchase:{subscriptionState:'SUBSCRIPTION_STATE_ACTIVE',acknowledgementState:'ACKNOWLEDGEMENT_STATE_PENDING',externalAccountIdentifiers:{obfuscatedExternalAccountId:hash('elomara:play:admin:admin'),obfuscatedExternalProfileId:hash('elomara:play:building:building')},lineItems:[{productId:'elomara_building_monthly',expiryTime:'2099-01-01T00:00:00Z',offerDetails:{basePlanId:'monthly'}}]},calls:[],async query(sql,args){this.queries.push({sql,args});if(sql.startsWith('SELECT p.building_id,'))return{rows:this.member?[{building_id:'building',kind:this.kind}]:[]};if(sql.includes('FROM public.buildings b WHERE b.id'))return{rows:[{kind:this.kind}]};if(sql.includes('FROM pg_catalog.pg_constraint'))return{rows:[{ready:this.catalogReady}]};if(sql.includes('SELECT 1 FROM public.profiles'))return{rowCount:this.member?1:0};if(sql.includes('SELECT * FROM private.play_purchases'))return{rows:this.known?[this.known]:[]};if(sql.includes('SELECT product_id,expires_at'))return{rows:[]};return{rows:[]};}};
fixture.logs=[];const context={console:{warn:(line)=>fixture.logs.push(line),info:(line)=>fixture.logs.push(line)},fixture,module:{exports:{}},require:createRequire(import.meta.url),Response,Request,URL,URLSearchParams,Buffer,AbortSignal,process:{env:{GOOGLE_PLAY_SERVICE_ACCOUNT_JSON:JSON.stringify({client_email:'service',private_key:'key'}),GOOGLE_PLAY_RTDN_AUDIENCE:'aud',GOOGLE_PLAY_RTDN_EMAIL:'pubsub@example.com'}},fetch:async(url,options)=>{fixture.calls.push({url,options});if(url.includes('oauth2.googleapis.com/token'))return Response.json({access_token:'server-token',expires_in:3600});if(url.endsWith(':acknowledge'))return new Response(null,{status:204});if(url.includes('purchases/voidedpurchases'))return Response.json({voidedPurchases:fixture.voided||[]});if(fixture.googleFails)return Response.json({error:'provider secret'},{status:403});return Response.json(fixture.purchase);}};
vm.runInNewContext(bundle.outputFiles[0].text,context);return{fixture,env:context.process.env,...context.module.exports};}
const request=(body,auth='valid')=>new Request('https://backend.invalid/functions/v1/play-billing',{method:'POST',headers:{authorization:`Bearer ${auth}`},body:JSON.stringify({...body,buildingId:'00000000-0000-0000-0000-000000000001'})});
const writes=f=>f.queries.filter(q=>/^INSERT|^UPDATE/.test(q.sql));
test('unauthenticated callers and residents cannot verify or obtain billing context',async()=>{const{fixture,default:handle}=setup();assert.equal((await handle(request({action:'verify',buildingId:'building',token:'x'},'bad'))).status,401);assert.equal(fixture.queries.length,0);fixture.member=false;assert.equal((await handle(request({action:'context',buildingId:'building'}))).status,403);assert.equal(fixture.calls.length,0);});
test('forged active flags cannot override Google failure',async()=>{const{fixture,default:handle}=setup();fixture.googleFails=true;assert.equal((await handle(request({action:'verify',buildingId:'building',token:'x',active:true}))).status,503);assert.equal(writes(fixture).length,0);assert.ok(fixture.queries.some(q=>q.sql==='ROLLBACK'));});
test('Google account and building identifiers must match before any activation or acknowledgement',async()=>{for(const field of ['obfuscatedExternalAccountId','obfuscatedExternalProfileId']){const{fixture,verifyToken}=setup();fixture.purchase.externalAccountIdentifiers[field]='forged';await assert.rejects(verifyToken('token',{id:'admin',building:'building'}));assert.equal(writes(fixture).length,0);assert.ok(!fixture.calls.some(c=>c.url.endsWith(':acknowledge')));}});
test('known token cannot be rebound to another building or admin',async()=>{const{fixture,verifyToken}=setup();fixture.known={building_id:'another',admin_id:'admin'};await assert.rejects(verifyToken('token',{id:'admin',building:'building'}));assert.equal(fixture.calls.length,0);assert.equal(writes(fixture).length,0);});
test('server verifies and acknowledges before committing; VIP and unrelated paid subscriptions are protected',async()=>{const{fixture,verifyToken}=setup();const result=await verifyToken('token',{id:'admin',building:'building'});assert.equal(result.verified,true);assert.ok(fixture.calls.some(c=>c.url.includes('purchases/subscriptionsv2/tokens/token')));assert.ok(fixture.calls.some(c=>c.url.endsWith(':acknowledge')));const subscription=writes(fixture).find(q=>q.sql.includes('public.building_subscriptions'));assert.match(subscription.sql,/status<>'vip'/);assert.match(subscription.sql,/billing_source='google_play'/);assert.equal(fixture.queries.at(-1).sql,'COMMIT');assert.ok(!JSON.stringify(result).includes('token'));});
test('unknown RTDN token cannot create an unbound subscription',async()=>{const{fixture,verifyToken}=setup();await verifyToken('unknown');assert.equal(fixture.calls.length,0);assert.equal(writes(fixture).length,0);});
test('pending purchases do not change the existing subscription or get acknowledged',async()=>{const{fixture,verifyToken}=setup();fixture.purchase.subscriptionState='SUBSCRIPTION_STATE_PENDING';await verifyToken('token',{id:'admin',building:'building'});assert.ok(!writes(fixture).some(q=>q.sql.includes('public.building_subscriptions')));assert.ok(!fixture.calls.some(c=>c.url.endsWith(':acknowledge')));});
test('forged notifications are rejected before DB and Google calls',async()=>{const{fixture,playNotification}=setup();assert.equal((await playNotification(request({message:{data:'forged'}}))).status,401);assert.equal(fixture.calls.length,0);assert.equal(fixture.queries.length,0);});
test('refund hint requires a matching Google-verified latest order and stays revoked on replay',async()=>{const{fixture,verifyToken}=setup();fixture.known={building_id:'building',admin_id:'admin',product_id:'elomara_building_monthly',play_state:'REFUNDED',last_order_id:'order-current'};fixture.purchase.latestOrderId='order-current';const result=await verifyToken('token');assert.equal(result.state,'REFUNDED');const ledger=writes(fixture).find(q=>q.sql.includes('INSERT INTO private.play_purchases'));assert.equal(ledger.args[9],false);assert.ok(!fixture.calls.some(c=>c.url.endsWith(':acknowledge')));});
test('refund of an older order does not revoke a later verified renewal',async()=>{const{fixture,verifyToken}=setup();fixture.known={building_id:'building',admin_id:'admin',product_id:'elomara_building_monthly',play_state:'REFUNDED',last_order_id:'older-order'};fixture.purchase.latestOrderId='renewal-order';const result=await verifyToken('token');assert.equal(result.state,'SUBSCRIPTION_STATE_ACTIVE');const ledger=writes(fixture).find(q=>q.sql.includes('INSERT INTO private.play_purchases'));assert.equal(ledger.args[9],true);});

test('restore confirms refunds with Google even when RTDN was missed',async()=>{const{fixture,verifyToken}=setup();fixture.purchase.latestOrderId='order-current';fixture.voided=[{purchaseToken:'token',orderId:'order-current'}];const result=await verifyToken('token',{id:'admin',building:'building'});assert.equal(result.state,'REFUNDED');const ledger=writes(fixture).find(q=>q.sql.includes('INSERT INTO private.play_purchases'));assert.equal(ledger.args[9],false);assert.ok(!fixture.calls.some(c=>c.url.endsWith(':acknowledge')));});
test('refunds for another token or older renewal do not revoke the current order',async()=>{const{fixture,verifyToken}=setup();fixture.purchase.latestOrderId='order-current';fixture.voided=[{purchaseToken:'another-token',orderId:'order-current'},{purchaseToken:'token',orderId:'old-order'}];const result=await verifyToken('token',{id:'admin',building:'building'});assert.equal(result.state,'SUBSCRIPTION_STATE_ACTIVE');assert.ok(fixture.calls.some(c=>c.url.endsWith(':acknowledge')));});

const notificationRequest=(auth='Bearer sensitive-id-token')=>new Request('https://backend.invalid/functions/v1/google-play-rtdn',{method:'POST',headers:{authorization:auth},body:JSON.stringify({message:{data:Buffer.from(JSON.stringify({packageName:'app.bunyan.residential',testNotification:{version:'1.0'}})).toString('base64')}})});
test('RTDN diagnostics identify the rejected stage without logging credentials or claims',async()=>{
 for(const scenario of ['header','configuration','jwt','identity']){
  const{fixture,env,playNotification}=setup();fixture.badJwt=false;fixture.claims={email:'private-email',email_verified:true};
  let auth='Bearer sensitive-id-token';
  if(scenario==='header')auth='';
  if(scenario==='configuration')delete env.GOOGLE_PLAY_RTDN_AUDIENCE;
  if(scenario==='jwt'){fixture.badJwt=true;fixture.jwtError={code:'ERR_JWT_CLAIM_VALIDATION_FAILED',claim:'aud'};}
  assert.equal((await playNotification(notificationRequest(auth))).status,401);
  assert.equal(fixture.queries.length,0);assert.equal(fixture.calls.length,0);
  const log=fixture.logs.join(' ');assert.match(log,/google_play_rtdn_auth_rejected/);assert.ok(!log.includes('sensitive-id-token'));assert.ok(!log.includes('private-email'));assert.ok(!log.includes('key'));
  if(scenario==='jwt'){assert.match(log,/google_token/);assert.match(log,/"claim":"aud"/);}
 }
});
test('authenticated Google test notification is acknowledged without database writes or purchase activation',async()=>{
 const{fixture,env,playNotification}=setup();fixture.badJwt=false;fixture.claims={email:'pubsub@example.com',email_verified:true};
 env.GOOGLE_PLAY_RTDN_AUDIENCE=' aud\n';env.GOOGLE_PLAY_RTDN_EMAIL=' pubsub@example.com\n';
 const response=await playNotification(notificationRequest());assert.equal(response.status,200);
 assert.equal(fixture.jwtOptions.audience,'aud');assert.deepEqual(Array.from(fixture.jwtOptions.algorithms),['RS256']);
 assert.equal(fixture.queries.length,0);assert.equal(fixture.calls.length,0);assert.ok(fixture.logs.includes('google_play_rtdn_test_accepted'));
});
test('an unverified push email remains rejected even when it matches configuration',async()=>{
 const{fixture,playNotification}=setup();fixture.badJwt=false;fixture.claims={email:'pubsub@example.com',email_verified:false};
 assert.equal((await playNotification(notificationRequest())).status,401);assert.equal(fixture.queries.length,0);
});

test('billing context exposes only the selected property’s products to supported clients', async () => {
 const {fixture,env,default:handle}=setup();
 env.GOOGLE_PLAY_BILLING_ENABLED='true';
 for (const kind of ['building','compound','village']) {
  fixture.kind=kind;
  const context=await (await handle(request({action:'context',catalogVersion:2}))).json();
  assert.equal(context.available,true);
  assert.deepEqual(context.productIds,[`elomara_${kind}_monthly`,`elomara_${kind}_annual`]);
 }
 const legacy=await (await handle(request({action:'context'}))).json();
 assert.equal(legacy.available,false);
 fixture.catalogReady=false;
 const beforeMigration=await (await handle(request({action:'context',catalogVersion:2}))).json();
 assert.equal(beforeMigration.available,false);
});

test('new purchases must match property type, while known building purchases survive reclassification', async () => {
 const {fixture,verifyToken}=setup();
 const actor={id:'admin',building:'building'};
 fixture.kind='compound';
 await assert.rejects(verifyToken('token',actor),/does not match/);
 assert.equal(writes(fixture).length,0);
 assert.equal(fixture.calls.some(call=>call.url.endsWith(':acknowledge')),false);
 fixture.known={building_id:'building',admin_id:'admin',product_id:'elomara_building_monthly'};
 assert.equal((await verifyToken('token',actor)).verified,true);
 fixture.known=null;
 fixture.purchase.lineItems[0].productId='elomara_compound_monthly';
 assert.equal((await verifyToken('compound-token',actor)).verified,true);
});
