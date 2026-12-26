import {registerHooks} from 'node:module';
import assert from 'node:assert/strict';
const sdk=`export const {tasks,kv,db,cache}=globalThis.fixture;export const fetch=(...args)=>globalThis.fixture.fetch(...args);
export class EndpointError extends Error{}
export const eq=()=>{},and=eq,integer=()=>({primaryKey(){},notNull(){}}),text=integer,table=()=>({});`;
registerHooks({resolve(spec,ctx,next){if(spec.endsWith('owner_generated.js'))return {url:'data:text/javascript,export const OWNER_ID=0',shortCircuit:true};if(['sdk','sdk/db'].includes(spec))return {url:'data:text/javascript,'+encodeURIComponent(sdk),shortCircuit:true};return next(spec,ctx);}});
const base='../tgcloud/',{fresh}=await import(base+'lib/state.js'),{labSchedule}=await import(base+'lib/time_distribution.js');
const id=11,session={initData:{user:{id}}},m={source:'global',symbol:'BTCUSDT'};
const s=fresh(m),row={userId:id,payload:JSON.stringify(s)},jobs=[],mem=new Map(),lock=new Set();
let uid=id,dbRow=row,now=labSchedule(id,Date.UTC(2026,11,29))[0].at;
Date.now=()=>now;
globalThis.fixture={
 tasks:{enqueue:async(name,args,t)=>jobs.push({name,t})},fetch:async()=>{throw Error('offline')},
 db:{select(){return this},from(){return this},where(){return this},get(){return dbRow}},
 cache:{add(k){if(lock.has(k))return false;lock.add(k);return true;}},
 kv:{get(k){return k.startsWith('cc532:')?structuredClone(mem.get(k)??null):{id:uid};},
 getMany(keys){return keys.map(()=>null)},compareAndSwap(k,prev,next){assert.deepEqual(prev,this.get(k));mem.set(k,structuredClone(next));return {ok:true};}}
};
const {default:api}=await import(base+'endpoints/cryptoLab.js');
const {default:tick}=await import(base+'tasks/paperTick.js'),{default:labTick}=await import(base+'tasks/asymmetricTick.js');
await assert.rejects(api({action:'start'},{initData:{user:{id:42}}}),/Доступ/);
await assert.rejects(api({action:'fake'},session),/Неизвестная/);
dbRow=null;assert.deepEqual(await api({},session),{exists:false});dbRow=row;
assert.equal((await api({},session)).enabled,false);
assert.equal((await api({action:'start'},session)).enabled,true);
assert.equal((await api({},session)).enabled,true);
assert.equal((await tick()).status,'queued');assert.equal(jobs[0].name,'asymmetricTick');assert.equal(jobs.length,1);
assert.equal((await tick()).status,'duplicate');assert.equal(jobs.length,1);
assert.equal((await labTick()).status,'partial');assert.equal((await api({},session)).lastAttempt,now);
now+=60000;assert.equal((await tick()).status,'waiting');
now+=840000;globalThis.fixture.tasks.enqueue=async()=>{throw Error('failed')};
assert.equal((await tick()).status,'waiting');assert.equal((await api({},session)).lastAttempt,now);
assert.equal((await api({action:'pause'},session)).enabled,false);now+=900000;
assert.equal((await tick()).status,'waiting');assert.equal((await api({},session)).lastAttempt,now-900000);
assert.deepEqual(s,JSON.parse(row.payload));
assert.equal(jobs.length,1);
now=labSchedule(id,now)[1].at;
await api({action:'start'},session);
assert.equal((await tick()).status,'partial'); // enqueue failed, fallback reached offline exchange
await api({action:'pause'},session);
now=labSchedule(id,now)[2].at;
globalThis.fixture.tasks.enqueue=async()=>jobs.push('unused');
assert.equal((await tick()).status,'waiting');assert.equal(jobs.length,1);
const {default:journal}=await import(base+'endpoints/cryptoHistory.js');
const {default:control}=await import(base+'endpoints/cryptoControl.js');
await assert.rejects(journal({},{initData:{user:{id:42}}}),/Доступ/);
await assert.rejects(control({action:'startResearch'},session),/Выберите/);
const entries=await journal({},session);
assert.deepEqual(entries.rows.map(e=>e.kind),['pause','error','start','pause','missed','error','start']);
assert.equal((await api({},session)).historyCount,7);
assert.equal((await api({},session)).enabled,false);
// Real owner command and scheduled mark path in an isolated runtime.
const input={action:'seriesOpen',symbol:'BTCUSDT',side:'long',step:50,third:'between',version:0};
await assert.rejects(api(input,{initData:{user:{id:42}}}),/Доступ/);
await assert.rejects(api({...input,symbol:'BAD'},session),/Проверьте/);
let price=100;
globalThis.fixture.fetch=async (url,options)=>{
 assert.ok(url.includes('orderbook'));assert.equal(options.method,'GET');
 return {ok:true,json:async()=>({retCode:0,result:{s:'BTCUSDT',b:[[price-.01,5]],a:[[price+.01,5]],ts:now}})};
};
const started=await api(input,session);
assert.equal(started.series.legs.length,1);assert.equal(started.enabled,false);
await assert.rejects(api(input,session),/изменилось/);
now+=60000;price=49;await tick();
const second=await api({},session);
assert.equal(second.series.legs[1].side,'short');
assert.equal((await api({action:'seriesPause',version:2},session)).series.paused,true);
now+=60000;price=51;await tick();
assert.equal((await api({},session)).series.legs.length,2);
await api({action:'seriesResume',version:3},session);
now+=60000;price=53;await tick();
const third=await api({},session);
assert.equal(third.series.legs[2].cost,60);
assert.equal(third.series.legs[2].side,'long');
const done=await api({action:'seriesClose',version:5},session);
assert.equal(done.series.active,false);assert.equal(done.series.closed,1);
assert.deepEqual(done.accounts,started.accounts);
const seriesRecords=await journal({strategy:'series',kind:'trades'},session);
assert.equal(seriesRecords.rows.length,6);
assert.equal(seriesRecords.rows.filter(x=>x.lastLeg).length,1);
assert.equal(seriesRecords.rows[0].seriesNet,done.series.net);
assert.equal((await journal({strategy:'series',kind:'system'},session)).rows.length,2);
console.log('PASS owner endpoints, independent series controls, scheduler steps and exit totals.');
const {finishLegacy,pendingExits}=await import(base+'lib/legacy_exits.js');
const pos={...m,price:100,qty:1,stop:95,take:102,cost:100,rule:'example',due:now+30000};
const manual={position:pos,cash:900,closed:0,fees:0,realized:0,wins:0};
const p={market:m,enabled:true,training:{lanes:{}},lastFillBook:0,lanes:{day:{paper:{wallets:{manual},cfg:{feePct:.1},events:[],log:[]}}}};
const old={state:{version:1,portfolio:p}};
let saves=0;
await finishLegacy(old,async url=>{
 assert.ok(url.includes('orderbook'));
 return {ok:true,json:async()=>({retCode:0,result:{s:m.symbol,b:[[105,3]],a:[[105.5,2]],ts:now}})};
},async()=>++saves);
assert.equal(pendingExits(p),0);assert.equal(manual.closed,1);assert.equal(manual.position,null);
assert.equal(p.lanes.day.paper.log.at(-1).reason,'take');assert.equal(saves,1);
await finishLegacy(old,async()=>assert.fail('Dormant portfolios must not fetch'),async()=>assert.fail());
console.log('PASS actual endpoints/tasks with stubbed SDK: owner gates, unsupported command, no server account, start, read, dispatch, retry, fallback, pause, original portfolio unchanged.');
import {verifyPlan} from '../release-plan.mjs';
import {readFile,readdir} from 'node:fs/promises';
const modules={};
for(const file of await readdir('tgcloud',{recursive:true}))if(file.endsWith('.js'))modules[file.slice(0,-3)]=true;
modules.schema='same';
const config=JSON.parse(await readFile('tgcloud.json','utf8'));
const remote={...modules,'tasks/newsTick':true};
const schedules={...config.schedules,'crypto-news-five-minutes':{task:'newsTick'}};
assert.equal(verifyPlan(remote,modules,schedules,config,false),1);
assert.throws(()=>verifyPlan({...remote,'tasks/unknown':true},modules,schedules,config,false));
assert.throws(()=>verifyPlan(remote,modules,schedules,config,true));
assert.throws(()=>verifyPlan({...remote,schema:'changed'},modules,schedules,config,false));
assert.equal(verifyPlan(modules,modules,config.schedules,config,true),0);
assert.deepEqual((await readdir('dist')).sort(),['index.html','lab-ui.js','lab.css']);
console.log('PASS minimum client assets, named retirements, schema preservation, unknown change rejection.');
