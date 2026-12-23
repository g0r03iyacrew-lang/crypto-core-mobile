// Live runtime checks without changing the saved portfolio or sending orders.
import {getFiles,runFunction} from './node_modules/@tgcloud/cli/src/api/endpoints.js';
import {readFile,readdir} from 'node:fs/promises';
import path from 'node:path';
const token=process.env.TGCLOUD_TOKEN||'',published=process.env.CHECK_PUBLISHED==='1';
if(!/^app8681209681:[A-Za-z0-9_-]+$/.test(token))throw Error('Incorrect app target');
const raw=(await getFiles(token)).canonical_modules,remote=Object.fromEntries(Object.entries(raw).map(([k,v])=>[k.replace(/\.js$/,''),v])),local={};
async function walk(dir,prefix=''){for(const e of await readdir(dir,{withFileTypes:true})){const rel=prefix+e.name,abs=path.join(dir,e.name);if(e.isDirectory())await walk(abs,rel+'/');else if(e.name.endsWith('.js'))local[rel.slice(0,-3)]=await readFile(abs,'utf8');}}await walk('tgcloud');
const sources=published?remote:local;
for(const n of ['tasks/paperTick','tasks/paperObserve','tasks/historyWarm','lib/paper_runner','lib/training_schedule'])if(!sources[n])throw Error('Training module absent');
const name='tasks/trainingSmoke';
const code=`import {fetch,cache} from 'sdk';import {market} from '../lib/public-market.js';import {collect} from '../lib/history.js';import {Strategy40 as S} from '../lib/strategy.js';import {effectiveOwner} from '../lib/owner_link.js';import {get} from '../lib/db-state.js';import {active,overview} from '../lib/state.js';
export default async function(){
 const id=await effectiveOwner(),row=id?await get(id):null;const m=row?.state?.portfolio?.market||{source:'global',symbol:'BTCUSDT'};
 const api=market(m,fetch),clock=await api.time(),p={...S.byId('scalp'),count:900},anchor=Math.floor((clock-5000)/(300*p.step))*300*p.step;
 // Local prefix isolates the health check from user history; only real exchange bars.
 const prefix='cc44qa:'+Math.floor(Date.now()/1000)+':',testCache={getMany:keys=>cache.getMany(keys.map(k=>prefix+k)),set:(k,v,o)=>cache.set(prefix+k,v,{ttl:90})};
 const start=Date.now(),first=await collect(api,testCache,m,p,anchor,1,{batch:3,parallel:2});const second=await collect(api,testCache,m,p,anchor,0,{batch:3});let snapshot=null;
 if(row){const r=overview(row.state);snapshot={active:active(row.state),research:r.research.enabled,strict:r.strict.enabled,reports:r.research.lanes.filter(l=>l.reportCurrent).length,strictReports:r.strict.lanes.filter(l=>l.reportCurrent).length,lastBookAge:r.status.lastBook?Math.round((Date.now()-r.status.lastBook)/1000):null};}
 return {ok:first.history?.rows.length===900&&first.requests===1&&second.history?.rows.length===900&&second.requests===0,elapsed:Date.now()-start,snapshot};
}`;
let result;for(let i=0;i<2;i++){try{result=(await runFunction(token,name,{...sources,[name]:code},{},{}))?.result;if(result?.ok)break;}catch{}}
if(!result?.ok)throw Error('Actual grouped candles and cache reuse not verified');
console.log('LIVE 900 closed candles, one request, three pages, zero-request cache reuse verified ('+result.elapsed+' ms).');
if(result.snapshot)console.log('Server learning status: '+JSON.stringify(result.snapshot));
else console.log('Server learning account not yet created.');
if(published&&result.snapshot?.active){
 // Start a real cache-only warm cycle immediately, in addition to the minute scheduler.
 // It cannot create or change a simulated or real trade.
 try{
  const w=(await runFunction(token,'tasks/historyWarm',sources,{},{}))?.result;
  if(w?.status==='warmed'){console.log('Immediate warm batch: '+w.requests+' public requests; '+w.duration+' ms.');for(const [id,p] of Object.entries(w.progress||{})){if(Number.isFinite(p.ready))console.log('Training cache '+id+': '+p.ready+'/'+p.count+' closed bars.');else console.warn('Training cache '+id+': source retry pending.');}}
  else if(w?.status==='already_warming')console.log('Scheduled warm batch already running.');
  else console.log('Warm task status: '+(w?.status||'not yet observed'));
 }catch{console.warn('Immediate warm batch not confirmed; scheduled job retries next minute.');}
}
