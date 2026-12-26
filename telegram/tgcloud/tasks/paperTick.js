import {tasks,cache,kv,fetch} from 'sdk';
import {currentRow,warm,observe} from '../lib/paper_runner.js';
import {profiles,active} from '../lib/state.js';
import {anchorAt,needsReport,delayForObservation} from '../lib/training_schedule.js';
import {labKey,dueLab,observeAsymmetric} from '../lib/asymmetric_runner.js';
import {readLab,openSymbols} from '../lib/asymmetric_paper.js';
import {policyKey} from '../lib/evidence_store.js';

async function dispatchLab(row,now,delay){
 const p=row.state.portfolio,source=p.market.source,id=row.userId;
 const raw=await kv.get(labKey(id,source)),s=readLab(raw,!!p.training.enabled);
 if(raw!=null&&!openSymbols(s).length&&!dueLab(id,s,now)&&(!s.enabled||now-s.lastAttempt<900000))return 'waiting';
 try{await tasks.enqueue('asymmetricTick',{}, {delay:Math.max(1,delay)});return 'queued';}
 catch{return 'inline';}
}
export default async function(){
 const row=await currentRow();
 if(!row)return {status:'locked'};
 const now=Date.now(),slot=Math.floor(now/60000),delay=delayForObservation(now);
 try{if(!await cache.add('cc44-dispatch:'+slot,1,{ttl:150}))return {status:'already_dispatched'};}catch{}
 let lab='error';
 try{lab=await dispatchLab(row,now,delay);}catch{}
 const inline=async()=>{
  if(lab!=='inline')return lab;
  const p=row.state.portfolio;
  try{return (await observeAsymmetric(row.userId,p.market.source,{store:kv,fetcher:fetch,inherit:!!p.training.enabled})).status;}
  catch{return 'error';}
 };
 if(!active(row.state))return {status:'idle',lab:await inline()};
 const prepare=profiles.some(p=>needsReport(row.state,p,anchorAt(p,now)));
 let deferred=false,queuedWarm=false;
 if(delay>0){try{await tasks.enqueue('paperObserve',{}, {delay});deferred=true;}catch{}}
 if(prepare){try{await tasks.enqueue('historyWarm',{}, {delay:1});queuedWarm=true;}catch{}}
 if(row.state.portfolio.training.enabled){
  let cached=false;
  try{cached=(await cache.get(policyKey(row.userId,row.state.portfolio.market)))?.complete===true;}catch{}
  if(!cached)try{await tasks.enqueue('deepResearch',{}, {delay:15});}catch{}
  try{await tasks.enqueue('forecastTick',{}, {delay:Math.max(1,Math.ceil((22000-now%60000)/1000))});}catch{}
 }
 const observed=deferred?{status:'queued'}:await observe();
 const status=await inline();
 if(prepare&&!queuedWarm){try{await warm();}catch{}}
 return {status:observed.status,warm:queuedWarm,delay:deferred?delay:0,lab:status};
}
