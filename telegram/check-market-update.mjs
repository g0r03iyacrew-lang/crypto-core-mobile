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
import {verifyPlan} from './release-plan.mjs';
const published=process.env.CHECK_PUBLISHED==='1',sources=published?remote:local;
const config=JSON.parse(await readFile('tgcloud.json','utf8'));
const count=verifyPlan(remote,local,state.schedules,config,published);
console.log('PASS verified module inventory, identical database schema and minute schedule. Retired modules pending: '+count);
if(process.argv.includes('--plan'))process.exit(0);
// Verify actual KV access and SHA implementation without claiming a test owner.
const qaName='tasks/cryptoOwnerSmoke';let linked;
try {const qa=await runFunction(token,qaName,{...sources,[qaName]:`import {effectiveOwner} from '../lib/owner_link.js';import {sha256Ascii} from '../lib/pairing_core.js';export default async function(){return {id:await effectiveOwner(),shaOK:sha256Ascii('abc')==='ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad'};}`},{},{});linked=qa?.result;}catch{fail('Owner linking runtime or persistent KV verification failed.');}
if(!linked||linked.shaOK!==true||!Number.isSafeInteger(linked.id)||linked.id<0||Number(secretOwner)>0&&linked.id!==Number(secretOwner))fail('Owner verification failed.');
if(!sources['endpoints/cryptoPair'])fail('Owner pairing endpoint is missing.');
console.log('Owner binding runtime verified without taking ownership; '+(linked.id?'owner configured.':'waiting for single-use code.'));

// Confirm the already provisioned database and recurring job, without changing user state.
try{
  const dbName='tasks/cryptoDBSmoke';const qa=await runFunction(token,dbName,{schema:sources.schema,[dbName]:`import {db} from 'sdk';import {portfolios} from '../schema.js';export default async function(){await db.select({revision:portfolios.revision}).from(portfolios).limit(1).all();return {ok:true};}`},{},{});
  if(qa?.result?.ok!==true)throw Error('db');
  const tasks=readTasksSummary(await getTasks(token));const job=tasks.schedules?.find(v=>v.name==='crypto-paper-minute');
  if(!job?.enabled||job.paused||tasks.inSync!==true)throw Error('schedule');
  console.log('Database read and recurring minute schedule verified.');
  if(published&&tasks.schedules.some(v=>v.name==='crypto-news-five-minutes'&&v.enabled&&!v.paused))throw Error('obsolete schedule');
}catch{fail('Database or background schedule verification failed.');}
// Run the exact lab adapter in the server runtime. Never pass a browser-supplied URL.
const probe='tasks/depthSmoke',code=`import {fetch} from 'sdk';
import {market} from '../lib/public-market.js';
import {Paper38} from '../lib/paper.js';
export default async function({source}){
 const symbol='BTCUSDT',api=market({source,symbol},fetch);
 const now=await api.time(),end=Math.floor((now-5000)/300000)*300000;
 const bars=await api.candles({minutes:5,step:300000},end-49*300000,end);
 const b=await api.depth();
 return {ok:bars.length===49&&Paper38.fresh(b,source,symbol,Date.now())&&b.ask>b.bid};
}`;
for(const source of ['global','eu','binance']){
 let verified=false;
 for(let attempt=0;attempt<3&&!verified;attempt++){
  try{verified=(await runFunction(token,probe,{...sources,[probe]:code},{source},{}))?.result?.ok===true;}catch{}
  if(!verified)await new Promise(r=>setTimeout(r,1500));
 }
 if(!verified&&source==='global')fail('Required market unavailable.');
 console.log(source+(verified?' LIVE time, book and 49 bars verified.':' optional market unavailable.'));
}
if(linked.id){
 try{
  const ctx={initData:{user:{id:linked.id}}};
  const r=(await runFunction(token,'endpoints/cryptoLab',sources,{action:'read'},ctx))?.result;
  if(typeof r?.exists!=='boolean')throw Error();
  if(r.exists){
   const h=(await runFunction(token,'endpoints/cryptoHistory',sources,{kind:'all'},ctx))?.result;
   if(!Array.isArray(h?.rows)||!Number.isInteger(h.total)||h.rows.length>24||!r.accounts?.random)throw Error();
   const seriesHistory=(await runFunction(token,'endpoints/cryptoHistory',sources,{strategy:'series',kind:'trades'},ctx))?.result;
   if(!r.series||!Array.isArray(seriesHistory?.rows)||seriesHistory.rows.some(e=>e.strategy!=='series'))throw Error();
   console.log('PASS owner-only lab, series and filtered history endpoints verified in read-only mode.');
  }
 }catch{fail('Owner lab or journal read failed.');}
}
