import {kv,cache,fetch} from 'sdk';
import {Strategy40 as S} from './strategy.js';
import {market} from './public-market.js';
import {collect} from './history.js';
import {anchorAt,WARM_BUDGET} from './training_schedule.js';
import {readNews} from './news_fetch.js';
import {historical,evidenceKey,updateShadow,reportShadow,newsContext,preferred} from './evidence_core.js';
export const policyKey=(id,m)=>'cc43:priority:'+id+':'+m.source+':'+m.symbol;
const keys=(kind,id,m)=>S.PROFILES.map(p=>evidenceKey(kind,id,m,p));
export async function researchCycle(id,s){
 if(!s?.portfolio?.training?.enabled)return{status:'paused'};
 const m=s.portfolio.market,slot=Math.floor(Date.now()/60000),lock='cc43:research-lock:'+id+':'+slot;
 if(!await cache.add(lock,1,{ttl:150}))return{status:'running'};
 try{if((await cache.get(policyKey(id,m)))?.complete===true)return{status:'current_cached'};}catch{}
 const now=Date.now(),ks=keys('history',id,m),reports=await kv.getMany(ks);
 // Prefer one missing/stale profile per invocation, rotate so a slow source doesn't starve others.
 const start=slot%S.PROFILES.length,idx=Array.from({length:4},(_,i)=>(i+start)%4).find(i=>!reports[i]||reports[i].period!==S.period(S.PROFILES[i],anchorAt(S.PROFILES[i],now)));
 // An unavailable horizon must not block research in the other three.
 try{
  const forward=await kv.getMany(keys('forward',id,m)),priority={complete:idx===undefined};
  S.PROFILES.forEach((p,i)=>{const rule=preferred(reports[i],reportShadow(forward[i],p),p,now);if(rule)priority[p.id]={rule,period:reports[i].period};});
  await cache.set(policyKey(id,m),priority,{ttl:175});
 }catch{}
 if(idx===undefined)return{status:'current',reports:4};
 const p=S.PROFILES[idx],api=market(m,fetch);
 try{
  const clock=await api.time(),anchor=anchorAt(p,clock);if(reports[idx]?.period===S.period(p,anchor))return{status:'current_profile',profile:p.id};
  const r=await collect(api,cache,m,p,anchor,WARM_BUDGET[p.id],{batch:3,parallel:2});
  const progress={profile:p.id,ready:r.ready,count:p.count,requests:r.requests,at:Date.now()};
  await cache.set(evidenceKey('progress',id,m,p),progress,{ttl:300});
  if(!r.history)return{status:'warming',...progress};
  const report=historical(r.history.rows,p,m);
  const saved=await kv.compareAndSwap(ks[idx],reports[idx],report);
  return {status:saved.ok?'validated':'conflict',...progress,chosen:report.chosen,passed:report.passed};
 }catch(e){try{await cache.set(evidenceKey('progress',id,m,p),{profile:p.id,at:Date.now(),error:String(e.message).slice(0,120)},{ttl:300});}catch{}return{status:'retry',profile:p.id};}
}
export async function captureForward(id,s,histories,clock,book,now){
 if(!s?.portfolio?.training?.enabled)return;
 const m=s.portfolio.market,ks=keys('forward',id,m),prior=await kv.getMany(ks);
 let context='unknown';if(Object.keys(histories).length)try{context=newsContext(await readNews(kv,now),now);}catch{}
 for(let i=0;i<S.PROFILES.length;i++){
  const p=S.PROFILES[i],next=updateShadow(prior[i],p,m,histories[p.id],clock,book,now,context);
  if(next!==prior[i])await kv.compareAndSwap(ks[i],prior[i],next);
 }
}
export async function evidenceOverview(id,m){
 const [hist,forward,progress]=await Promise.all([kv.getMany(keys('history',id,m)),kv.getMany(keys('forward',id,m)),cache.getMany(keys('progress',id,m))]);
 return S.PROFILES.map((p,i)=>{
  const report=hist[i],live=reportShadow(forward[i],p),current=!!report&&report.period===S.period(p,anchorAt(p,Date.now())),confirmed=!!preferred(report,live,p,Date.now());
  return {id:p.id,name:p.name,count:p.count,current,report,live,progress:progress[i],confirmed:!!confirmed};
 });
}
