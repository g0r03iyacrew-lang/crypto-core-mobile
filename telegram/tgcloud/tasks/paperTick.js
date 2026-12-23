import {fetch,cache} from 'sdk';
import {effectiveOwner} from '../lib/owner_link.js';
import {get,save} from '../lib/db-state.js';
import {profiles,active,applyObservation} from '../lib/state.js';
import {market} from '../lib/public-market.js';
import {collect} from '../lib/history.js';
import {Paper38 as P} from '../lib/paper.js';
export default async function(){
 const ownerId=await effectiveOwner();if(!ownerId)return{status:'locked'};const row=await get(ownerId);if(!row||!active(row.state))return{status:'idle'};let s=row.state;const m=s.portfolio.market,profile=profiles[s.cursor];s.cursor=(s.cursor+1)%profiles.length;s.status.lastAttempt=Date.now();let h=null;
 const api=market(m,fetch);
 try{
   if(s.portfolio.enabled||s.portfolio.training.enabled){const time=await api.time(),anchor=Math.floor((time-5000)/profile.step)*profile.step;try{const result=await collect(api,cache,m,profile,anchor);h=result.history;s.status.history[profile.id]={ready:result.ready,count:result.count};s.status.problem=h?'':'Загрузка исторических свечей';}catch(e){s.status.problem='История: '+String(e.message).slice(0,160);}}
 }catch(e){s.status.problem='История: '+String(e.message).slice(0,160);}
 // Even if history is missing, freshly observed price may close an existing PAPER position.
 try{let clock=null;try{clock=await api.time();}catch{}const book=await api.depth(),now=Date.now();if(!P.fresh(book,m.source,m.symbol,now))throw Error('Стакан устарел или повреждён');const candidate=JSON.parse(JSON.stringify(s));applyObservation(candidate,profile,h,clock,book,now);s=candidate;s.status.lastBook=book.received;if(!clock)s.status.problem='Нет времени биржи; новые входы запрещены';}catch(e){s.status.problem='Рынок: '+String(e.message).slice(0,160);}
 // All financial simulation state and telemetry are persisted in a single compare-and-swap.
 // A concurrent pause or control command wins: drop this computation rather than double fill.
 return{status:await save(row,s)?'observed':'revision_changed',profile:profile.id,lastBook:s.status.lastBook,problem:s.status.problem};
}
