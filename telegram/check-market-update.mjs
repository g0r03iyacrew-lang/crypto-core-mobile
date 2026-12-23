// Verify the existing project and run the actual gateway code inside Telegram's cloud.
// This smoke test uses only public exchange requests and a CLI test context.
import {getFiles,getTasks,runFunction} from './node_modules/@tgcloud/cli/src/api/endpoints.js';
import {readTasksSummary} from './node_modules/@tgcloud/cli/src/core/tasks.js';
import {readFile,readdir} from 'node:fs/promises';
import path from 'node:path';
const token=process.env.TGCLOUD_TOKEN||'',secretOwner=process.env.CRYPTO_TG_OWNER_ID||'0';
const fail=s=>{console.error(s);process.exit(1);};
if(!/^app8681209681:[A-Za-z0-9_-]+$/.test(token)||!/^\d{1,15}$/.test(secretOwner)||!Number.isSafeInteger(Number(secretOwner)))fail('Invalid target or owner configuration.');
async function snapshot(){try{return await getFiles(token);}catch{fail('Could not read the target snapshot.');}}
const state=await snapshot(),raw=state?.canonical_modules;
if(!raw||typeof raw!=='object'||Array.isArray(raw))fail('Unexpected cloud module map.');
const remote=Object.fromEntries(Object.entries(raw).map(([k,v])=>[k.replace(/\.js$/,''),v]));
if(typeof remote.schema!=='string'||!remote.schema.includes('crypto_core_paper_v42')||typeof remote['tasks/paperTick']!=='string'||typeof remote['endpoints/cryptoHealth']!=='string'||!state.static||state.schedules?.['crypto-paper-minute']?.task!=='paperTick')fail('Target is not the previously verified CRYPTO CORE project.');
const owner=remote['lib/owner_generated']?.match(/OWNER_ID\s*=\s*(\d+)/)?.[1];if(owner===undefined||Number(owner)>0&&owner!==secretOwner)fail('Existing owner cannot be overwritten or removed.');
console.log('Existing CRYPTO CORE project verified; owner is preserved or remains locked.');
const local={};async function walk(dir,prefix=''){for(const e of await readdir(dir,{withFileTypes:true})){const rel=prefix+e.name,abs=path.join(dir,e.name);if(e.isDirectory())await walk(abs,rel+'/');else if(e.name.endsWith('.js'))local[rel.slice(0,-3)]=await readFile(abs,'utf8');}}await walk('tgcloud');
if(Object.keys(remote).some(k=>!Object.hasOwn(local,k)))fail('Unexpected remote module would be removed.');
const name='endpoints/cryptoMarket',sources=process.env.CHECK_PUBLISHED==='1'?remote:local;
if(!sources[name])fail('Market gateway module is missing.');
// Verify actual KV access and SHA implementation without claiming a test owner.
const qaName='tasks/cryptoOwnerSmoke';let linked;
try {const qa=await runFunction(token,qaName,{...sources,[qaName]:`import {effectiveOwner} from '../lib/owner_link.js';import {sha256Ascii} from '../lib/pairing_core.js';export default async function(){return {id:await effectiveOwner(),shaOK:sha256Ascii('abc')==='ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad'};}`},{},{});linked=qa?.result;}catch{fail('Owner linking runtime or persistent KV verification failed.');}
if(!linked||linked.shaOK!==true||!Number.isSafeInteger(linked.id)||linked.id<0||Number(secretOwner)>0&&linked.id!==Number(secretOwner))fail('Owner verification failed.');
if(!sources['endpoints/cryptoPair'])fail('Owner pairing endpoint is missing.');
console.log('Owner binding runtime verified without taking ownership; '+(linked.id?'owner configured.':'waiting for single-use code.'));
const uid=linked.id||1;
// Confirm the already provisioned database and recurring job, without changing user state.
try{
  const dbName='tasks/cryptoDBSmoke';const qa=await runFunction(token,dbName,{schema:sources.schema,[dbName]:`import {db} from 'sdk';import {portfolios} from '../schema.js';export default async function(){await db.select({revision:portfolios.revision}).from(portfolios).limit(1).all();return {ok:true};}`},{},{});
  if(qa?.result?.ok!==true)throw Error('db');
  const tasks=readTasksSummary(await getTasks(token));const job=tasks.schedules?.find(v=>v.name==='crypto-paper-minute');
  if(!job?.enabled||job.paused||tasks.inSync!==true)throw Error('schedule');
  console.log('Database read and recurring minute schedule verified.');
  if(!linked.id){const tick=await runFunction(token,'tasks/paperTick',sources,{},{});if(tick?.result?.status!=='locked')throw Error('locked');console.log('Background task verified: waiting for owner; no account changes.');}
}catch{fail('Database or background schedule verification failed.');}
async function call(input,label){try{const result=await runFunction(token,name,sources,input,{initData:{user:{id:uid}}});const r=result?.result;if(!r||r.status!==200||!r.body)throw Error(label+': no successful exchange response.');return r.body;}catch(e){const status=Number.isInteger(e?.status)&&e.status>=100&&e.status<=599?` HTTP ${e.status}`:'';throw Error(label+': runtime error'+status+'.');}}
const now=Date.now(),end=String(Math.floor(now/300000)*300000-1);
async function checkSource(source){
 const by=source!=='binance';const time=await call({source,path:by?'/v5/market/time':'/api/v3/time',params:{}},source+' time');
 const clock=by?Number(time?.result?.timeSecond)*1000:Number(time.serverTime);if(!Number.isFinite(clock)||Math.abs(clock-Date.now())>120000)throw Error(source+' stale clock.');
 const tick=await call({source,path:by?'/v5/market/tickers':'/api/v3/ticker/24hr',params:by?{category:'spot'}:{symbols:'["BTCUSDT"]'}},source+' ticker');const rows=by?tick.result?.list:tick;if(!Array.isArray(rows)||!rows.some(x=>x.symbol==='BTCUSDT'&&Number(x.lastPrice)>0))throw Error(source+' invalid ticker.');
 const depth=await call({source,path:by?'/v5/market/orderbook':'/api/v3/depth',params:by?{category:'spot',symbol:'BTCUSDT',limit:'50'}:{symbol:'BTCUSDT',limit:'50'}},source+' depth');const d=by?depth.result:depth,b=by?d?.b:d?.bids,a=by?d?.a:d?.asks;if(!(Number(b?.[0]?.[0])>0&&Number(a?.[0]?.[0])>=Number(b[0][0])))throw Error(source+' invalid book.');
 const limit=source==='global'?'1000':'3';const hist=await call({source,path:by?'/v5/market/kline':'/api/v3/klines',params:by?{category:'spot',symbol:'BTCUSDT',interval:'5',end,limit}:{symbol:'BTCUSDT',interval:'5m',endTime:end,limit}},source+' candles');const list=by?hist.result?.list:hist;if(!Array.isArray(list)||list.length!==Number(limit)||!list.every(x=>Array.isArray(x)&&x.length===6&&Number(x[0])<=Number(end)&&Number(x[4])>0))throw Error(source+' invalid candles.');
 if(source==='global'){const old=String(Math.floor((now-720*86400000)/14400000)*14400000-1);const long=await call({source,path:'/v5/market/kline',params:{category:'spot',symbol:'BTCUSDT',interval:'240',end:old,limit:'3'}},source+' long spot');if(long.result?.list?.length!==3||!long.result.list.every(x=>Number(x[0])<=Number(old)))throw Error('720-day spot candles not received');console.log('Global 720-day 4-hour historical request verified.');}
 console.log(source+': LIVE time, ticker, depth and '+limit+' closed candles verified.');
}
// The selected Bybit Global market is release-critical. Other sources are checked
// independently; an upstream regional outage must not prevent owner linking.
for(const source of ['global','eu','binance']){
 let verified=false,reason='';
 for(let attempt=0;attempt<2&&!verified;attempt++){
   try{await checkSource(source);verified=true;}catch(e){reason=String(e.message).slice(0,120);if(attempt===0)await new Promise(r=>setTimeout(r,1500));}
 }
 if(!verified){if(source==='global')fail('Required market unavailable: '+reason);console.warn('Optional market not confirmed: '+reason);}
}
console.log('Required live gateway checks passed. No account or order endpoints were used.');
