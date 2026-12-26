import {setTimeout as delay} from 'node:timers/promises';
const name='tasks/labSmoke';
const code=`import {kv,fetch} from 'sdk';
import {effectiveOwner} from '../lib/owner_link.js';
import {get} from '../lib/db-state.js';
import {market} from '../lib/public-market.js';
import {labKey,labView} from '../lib/asymmetric_runner.js';
import {readLab} from '../lib/asymmetric_paper.js';
import {beginSeries,updateSeries} from '../lib/reversal.js';
import {liquiditySnapshot} from '../lib/liquidity_intelligence.js';
export default async function(){
 const id=await effectiveOwner(),row=id?await get(id):null;
 const m=row?.state?.portfolio?.market||{source:'global',symbol:'BTCUSDT'};
 const raw=row?await kv.get(labKey(id,m.source)):null;
 const s=readLab(raw,!!row?.state?.portfolio?.training?.enabled),now=Date.now();
 const r=labView(id||1,m.source,s,now);
 const api=market({...m,symbol:r.schedule[0].symbol},fetch),clock=await api.time(),p={minutes:5,step:300000};
 const end=Math.floor((clock-5000)/p.step)*p.step;
 const rows=await api.candles(p,end-49*p.step,end),book=await api.depth();
 const snapshot=liquiditySnapshot(rows.map(x=>({high:x[2],low:x[3],close:x[4],volume:x[5]})),book);
 // Exercise price/fee math in memory, without sending controls or writing a ledger.
 const trial=beginSeries(null,{side:'long',symbol:r.schedule[0].symbol,step:50,third:'between'},book,now);
 const closed=updateSeries(trial.state,book,now,true);
 const ok=Number.isFinite(closed.state.net)&&closed.events.length===1&&r.series.base===20&&r.schedule.length===10&&new Set(r.schedule.map(x=>x.symbol)).size===10&&
  r.schedule.filter(x=>x.control).length===5&&Object.keys(r.accounts).length===5&&
  snapshot.status==='ready'&&snapshot.book?.status==='ready'&&s.version===533;
 return {ok,hasAccount:!!row,enabled:s.enabled,recent:!!s.lastAttempt&&now-s.lastAttempt<1050000};
}`;
export async function verifyLab({token,sources,published,runFunction}){
 for(const path of ['endpoints/cryptoLab','lib/reversal','tasks/asymmetricTick','lib/journal','endpoints/cryptoHistory','lib/asymmetric_runner','lib/liquidity_intelligence']){
  if(!sources[path])throw Error('Missing lab module '+path);
 }
 if(!sources['tasks/paperTick']?.includes('asymmetricTick'))throw Error('Missing lab dispatcher');
 async function check(){
  for(let i=0;i<3;i++){
   try{
    const r=(await runFunction(token,name,{...sources,[name]:code},{},{}))?.result;
    if(r?.ok)return r;
   }catch{}
   if(i<2)await delay(2000);
  }
  throw Error('Could not verify paper lab, public depth and 49 closed candles');
 }
 let r=await check();
 console.log('PASS 5.5.0 cloud lab, 5 accounts, 10 pairs, 5 control windows, 49 real candles, depth and read-only reversal math.');
 if(!published)return;
 const assets=[['/',['CRYPTO CORE 5.5.0','id="asymmetricLab"','id="tradeHistory"','id="seriesPanel"','lab-ui.js','lab.css']],
  ['/lab-ui.js',['cryptoLab','cryptoHistory','seriesOpen','seriesClose','alToggle','text/csv']],['/lab.css',['#events']]];
 for(const [path,markers] of assets){
  let ok=false;
  for(let i=0;i<4;i++){
   try{
    const res=await fetch('https://app8681209681.tgcloud.ai'+path,{signal:AbortSignal.timeout(15000),redirect:'error'});
    const text=await res.text();
    if(res.ok&&markers.every(x=>text.includes(x))){ok=true;break;}
   }catch{}
   if(i<3)await delay(3000);
  }
  if(!ok)throw Error('Hosted 5.5.0 asset unavailable '+path);
 }
 console.log('PASS hosted CRYPTO CORE 5.5.0, lab UI and styles.');
 if(r.hasAccount&&r.enabled&&!r.recent){
  try{await runFunction(token,'tasks/asymmetricTick',sources,{},{});}catch{}
  r=await check();
  if(r.enabled&&!r.recent)throw Error('No current lab heartbeat');
 }
 console.log('Paper lab startup '+(!r.hasAccount?'awaiting setup':!r.enabled?'paused':'active, recent heartbeat confirmed'));
}

import {getFiles,runFunction} from './node_modules/@tgcloud/cli/src/api/endpoints.js';
import {readdir,readFile} from 'node:fs/promises';
const token=process.env.TGCLOUD_TOKEN||'',published=process.env.CHECK_PUBLISHED==='1';
if(!/^app8681209681:[A-Za-z0-9_-]+$/.test(token))throw Error('Wrong app');
const sources={};
if(published){
 let raw;
 try{raw=(await getFiles(token)).canonical_modules;}catch{throw Error('Failed to check published lab');}
 for(const [k,v] of Object.entries(raw))sources[k.replace(/\.js$/,'')]=v;
}else{
 for(const f of await readdir('tgcloud',{recursive:true}))if(f.endsWith('.js'))sources[f.slice(0,-3)]=await readFile('tgcloud/'+f,'utf8');
}
await verifyLab({token,sources,published,runFunction});
