import {fetch,cache} from 'sdk';
import {effectiveOwner} from './owner_link.js';
import {get,save} from './db-state.js';
import {profiles,active,applyBatchObservation} from './state.js';
import {market} from './public-market.js';
import {collect} from './history.js';
import {Paper38 as P} from './paper.js';
import {captureForward,policyKey} from './evidence_store.js';
import {WARM_BUDGET,LIVE_COUNT,anchorAt,needsReport,needsObservation,warmKey,describeHistory} from './training_schedule.js';
export async function currentRow(){const id=await effectiveOwner();if(!id)return null;return await get(id);}
export async function warm(){
 const row=await currentRow();if(!row||!active(row.state))return{status:'idle'};
 const s=row.state,m=s.portfolio.market;
 // Same market only; one bounded batch per minute, no DB balance changes.
 if(!await cache.add('cc44-warm:'+m.source+':'+m.symbol+':'+Math.floor(Date.now()/60000),1,{ttl:150}))return {status:'already_warming'};
 const api=market(m,fetch),clock=await api.time(),progress={},start=Date.now();let requests=0;
 for(const p of profiles){
   const anchor=anchorAt(p,clock);if(!needsReport(s,p,anchor))continue;
   try{const r=await collect(api,cache,m,p,anchor,WARM_BUDGET[p.id],{batch:3,parallel:2,stableOnly:true});requests+=r.requests;progress[p.id]=describeHistory(p,r,anchor,true,Date.now());}
   catch(e){progress[p.id]={count:p.count,anchor,full:true,at:Date.now(),error:String(e.message).slice(0,130)};if(/429|rate|limit|too many/i.test(String(e.message)))break;}
 }
 await cache.set(warmKey(m),{at:Date.now(),profiles:progress,requests,duration:Date.now()-start},{ttl:180});
 return{status:'warmed',progress,requests,duration:Date.now()-start};
}
export async function observe(){
 const row=await currentRow();if(!row||!active(row.state))return {status:'idle'};
 let s=row.state;const m=s.portfolio.market,api=market(m,fetch),histories={};s.status.lastAttempt=Date.now();s.status.problem='';
 s.status.history??={};const failures=[];
 // Load all due timeframes in one invocation. Unfinished training never delays
 // open-position checks with bulk requests; warming is handled on its own task.
 let time=null,forward=null;
 try{time=await api.time();}catch(e){failures.push('Время: '+String(e.message).slice(0,100));}
 if(time){
   const due=profiles.filter(p=>needsObservation(s,p,anchorAt(p,time)));
   // At most two in parallel. Each profile is independently fail-closed.
   for(let i=0;i<due.length;i+=2)await Promise.all(due.slice(i,i+2).map(async p=>{
    const anchor=anchorAt(p,time),full=needsReport(s,p,anchor),target=full?p:{...p,count:Math.min(LIVE_COUNT,p.count)};
    try{
      const result=await collect(api,cache,m,target,anchor,full?2:4,{batch:3,parallel:1,fetchStable:!full});
      s.status.history[p.id]=describeHistory(p,result,anchor,full,Date.now());
      if(result.history)histories[p.id]=full?result.history:{...result.history,live:true};else if(full)failures.push(p.name+': подготовка истории');
    }catch(e){failures.push(p.name+': '+String(e.message).slice(0,100));}
   }));
 }
 // Never use an old book for entries. Re-read the clock after all history calls.
 try{
  let priority={};try{priority=await cache.get(policyKey(row.userId,m))||{};}catch{}
  let clock=null;try{clock=await api.time();}catch{}
  const book=await api.depth(),now=Date.now();if(!P.fresh(book,m.source,m.symbol,now))throw Error('Стакан устарел или повреждён');
  const candidate=JSON.parse(JSON.stringify(s));applyBatchObservation(candidate,histories,clock,book,now,priority);s=candidate;s.status.lastBook=book.received;
  forward={clock,book,now};
  if(!clock)failures.push('Нет времени биржи; новые входы запрещены');
 }catch(e){failures.push('Рынок: '+String(e.message).slice(0,130));}
 s.status.problem=failures.join(' · ').slice(0,300);
 const saved=await save(row,s);
 if(saved&&forward)try{await captureForward(row.userId,s,histories,forward.clock,forward.book,forward.now);}catch{}
 return{status:saved?'observed':'revision_changed',profiles:Object.keys(histories),lastBook:s.status.lastBook,problem:s.status.problem};
}
