import { test } from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { build } from 'esbuild';

const compiled = await build({
  entryPoints: ['src/services/playUpdates.ts'], bundle: true, write: false,
  platform: 'node', format: 'cjs',
  plugins: [{ name: 'mock-native-play', setup(b) {
    b.onResolve({filter:/^@capacitor\//}, a=>({path:a.path,namespace:'mock'}));
    b.onLoad({filter:/.*/,namespace:'mock'},()=>({contents:'export const Capacitor=globalThis.mock.Capacitor;export const registerPlugin=()=>globalThis.mock.bridge;export const App=globalThis.mock.App;'}));
  }}],
});
function setup(opts={}) {
  let now=1000000;
  const calls=[];
  const stored=new Map();
  const mock={
    Capacitor:{getPlatform:()=>opts.platform||'android',isPluginAvailable:()=>opts.supported!==false},
    bridge:{check:async()=>{calls.push('check');if(opts.offline)throw Error('offline');return opts.result||{available:true,versionCode:123};},
      openStore:async()=>{calls.push('store');if(opts.openFails)throw Error('store');}},
    App:{addListener:async(_,cb)=>{mock.resume=cb;return {remove:async()=>{}};}},
  };
  const context={mock,module:{exports:{}},Date:{now:()=>now},localStorage:{getItem:k=>stored.get(k),setItem:(k,v)=>stored.set(k,v)}};
  vm.runInNewContext(compiled.outputFiles[0].text,context);
  return {api:context.module.exports,calls,mock,advance:ms=>{now+=ms;}};
}
test('available release appears once without opening the store or forcing an update',async()=>{
  const {api,calls,mock}=setup();
  api.initializePlayUpdates();api.initializePlayUpdates();await api.checkPlayUpdate();
  assert.equal(api.getPlayUpdateSnapshot().versionCode,123);
  assert.equal(api.getPlayUpdateSnapshot().read,false);
  mock.resume({isActive:true});await api.checkPlayUpdate();
  assert.deepEqual(calls,['check']);
});
test('later marks read but keeps the card; newer release becomes unread',async()=>{
  const opts={result:{available:true,versionCode:123}};
  const {api,advance}=setup(opts);
  await api.checkPlayUpdate();api.markPlayUpdateRead();
  assert.equal(api.getPlayUpdateSnapshot().read,true);
  advance(1800000);await api.checkPlayUpdate();
  assert.equal(api.getPlayUpdateSnapshot().read,true);
  opts.result={available:true,versionCode:124};advance(1800000);await api.checkPlayUpdate();
  assert.equal(api.getPlayUpdateSnapshot().versionCode,124);
  assert.equal(api.getPlayUpdateSnapshot().read,false);
});
test('explicit store click only; unavailable update clears after returning',async()=>{
  const opts={};
  const {api,calls}=setup(opts);
  await api.checkPlayUpdate();
  assert.equal(await api.openPlayUpdate(),true);
  assert.deepEqual(calls,['check','store']);
  opts.result={available:false};await api.checkPlayUpdate();
  assert.equal(api.getPlayUpdateSnapshot().versionCode,null);
});
test('offline retries are throttled, unsupported platforms stay silent',async()=>{
  const opts={offline:true};
  const {api,calls,advance}=setup(opts);
  await api.checkPlayUpdate();await api.checkPlayUpdate();
  assert.equal(api.getPlayUpdateSnapshot().versionCode,null);
  assert.deepEqual(calls,['check']);
  opts.offline=false;advance(300000);await api.checkPlayUpdate();
  assert.equal(api.getPlayUpdateSnapshot().versionCode,123);
  for(const o of [{platform:'web'},{supported:false}]){
    const s=setup(o);s.api.initializePlayUpdates();await s.api.checkPlayUpdate();
    assert.deepEqual(s.calls,[]);
  }
});
test('store opening failure leaves notice unread and usable',async()=>{
  const {api}=setup({openFails:true});
  await api.checkPlayUpdate();
  assert.equal(await api.openPlayUpdate(),false);
  assert.equal(api.getPlayUpdateSnapshot().read,false);
});
