import {cache,kv,fetch} from 'sdk';
import {Strategy40 as S} from './strategy.js';
import {market} from './public-market.js';
import {collect} from './history.js';
import {anchorAt,WARM_BUDGET} from './training_schedule.js';
import {readNews} from './news_fetch.js';
import {newsContext} from './evidence_core.js';
import {forecastKey,canIssue,HORIZONS,blankForecast,trainProfile,advance,overviewForecast} from './forecast_core.js';
const order=['scalp','day','scalp','swing','scalp','day','scalp','position'];
const progressKey=(id,m,p)=>forecastKey(id,m,p)+':progress';
export async function forecastCycle(id,s,requested=null){
 if(!s?.portfolio?.training?.enabled)return{status:'paused'};
 const m=s.portfolio.market,slot=Math.floor(Date.now()/60000),p=S.byId(requested||order[slot%order.length]);if(!p)return{status:'invalid_profile'};const key=forecastKey(id,m,p);
 if(!await cache.add('cc44:forecast-lock:'+id+':'+p.id+':'+slot,1,{ttl:150}))return{status:'running'};
 let prior=await kv.get(key),state=prior||blankForecast(p),now=Date.now(),approx=anchorAt(p,now),report=state.report,stale=!report||report.period!==S.period(p,approx);
 const due=HORIZONS[p.id].some(h=>state.ledgers[h.id]?.pending?.target<=approx),needed=HORIZONS[p.id].some(h=>!state.ledgers[h.id]?.pending&&report?.models[h.id]?.model);
 if(!stale&&!due&&(!needed||!canIssue(p,approx,now)))return{status:'waiting',profile:p.id};
 const api=market(m,fetch);
 try{
  const clock=await api.time(),anchor=anchorAt(p,clock);stale=!report||report.period!==S.period(p,anchor);
  // Settle already-recorded forecasts first; an unfinished retrain may never
  // block an overdue outcome. No new exchange/book request when nothing is due.
  const full=stale&&!due,target=full?p:{...p,count:Math.min(600,p.count)};
  const r=await collect(api,cache,m,target,anchor,full?WARM_BUDGET[p.id]:4,{batch:3,parallel:2});
  if(full)await cache.set(progressKey(id,m,p),{ready:r.ready,count:p.count,requests:r.requests,at:Date.now()},{ttl:600});
  if(!r.history)return{status:'warming',profile:p.id,ready:r.ready,count:target.count,requests:r.requests};
  if(full)state={...state,report:trainProfile(r.history.rows,p)};
  let news='unknown';try{const at=Date.now();news=newsContext(await readNews(kv,at),at);}catch{}
  const observed=Date.now(),next=advance(state,p,r.history.rows,observed,news)||state;
  if(next===prior)return{status:'unchanged',profile:p.id};
  if(JSON.stringify(next).length>60000)throw Error('Размер состояния прогноза превышает лимит');
  const saved=await kv.compareAndSwap(key,prior,next);
  return{status:saved.ok?(full?'trained':'observed'):'conflict',profile:p.id,count:r.history.rows.length,requests:r.requests,issued:Object.values(next.ledgers).filter(x=>x.pending).length,completed:Object.values(next.ledgers).reduce((a,x)=>a+x.n,0),models:Object.entries(next.report?.models||{}).map(([id,x])=>({id,passed:!!x.passed,n:x.hold?.n||0}))};
 }catch(e){try{await cache.set(progressKey(id,m,p),{error:String(e.message).slice(0,120),at:Date.now()},{ttl:600});}catch{}return{status:'retry',profile:p.id};}
}
export async function forecasts(id,m,enabled){
 const keys=S.PROFILES.map(p=>forecastKey(id,m,p)),[states,progress]=await Promise.all([kv.getMany(keys),cache.getMany(S.PROFILES.map(p=>progressKey(id,m,p)))]),now=Date.now();
 return {market:m,enabled,at:now,profiles:S.PROFILES.flatMap((p,i)=>overviewForecast(states[i],p,now).map(h=>({...h,profile:p.id,progress:progress[i]})))};
}
