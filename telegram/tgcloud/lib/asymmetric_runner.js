import {Paper38 as P} from './paper.js';
import {market,verifyRows} from './public-market.js';
import {labSchedule,dueSlots} from './time_distribution.js';
import {liquiditySnapshot} from './liquidity_intelligence.js';
import {readLab,enterLab,settleLab,markLab,metrics,correlation,openSymbols,RULES} from './asymmetric_paper.js';

export const labKey=(id,source)=>'cc532:lab:'+id+':'+source;
const five={minutes:5,step:300000};
const day=86400000;
function checkBook(book,source,symbol,at){
 if(!P.fresh(book,source,symbol,at)||book.bid>=book.ask||book.received>at||Math.abs(at-book.ts)>10000||
   book.bids.some(r=>r[1]<=0)||book.asks.some(r=>r[1]<=0))throw Error('Book rejected');
}
async function batches(list,fn){
 for(let i=0;i<list.length;i+=2)await Promise.all(list.slice(i,i+2).map(fn));
}
function compact(s){
 // Keep an atomic journal below the existing KV ceiling. Never prune balances or counters.
 const over=()=>JSON.stringify(s).length>56000;
 while(over()&&s.observations.length>1)s.observations.shift();
 while(over()){
  const a=Object.values(s.accounts).sort((a,b)=>b.trades.length-a.trades.length)[0];
  if(a.trades.length<=1)throw Error('Paper state too large');
  a.trades.shift();
 }
 return s;
}
export function labView(id,source,s,now){
 const schedule=labSchedule(id,now);
 const next=schedule.find(t=>t.at+60000>now&&t.at>s.lastAt)??labSchedule(id,now+day)[0];
 const accounts=Object.fromEntries(Object.entries(s.accounts).map(([k,a])=>[k,{...a,...metrics(a,now)}]));
 return {source,at:now,enabled:s.enabled,legacy:!!s.legacy,accounts,schedule,next,
  rules:RULES,observations:s.observations,lastAttempt:s.lastAttempt,issues:s.issues,errors:s.errors};
}
export function dueLab(id,s,now){
 return s.enabled&&dueSlots(labSchedule(id,now),now).some(t=>t.at>s.lastAt);
}
export async function setLab(store,id,source,enabled,now){
 const key=labKey(id,source);
 for(let i=0;i<3;i++){
  const prior=await store.get(key),s=readLab(prior);
  s.enabled=enabled;
  if((await store.compareAndSwap(key,prior,compact(s))).ok)return labView(id,source,s,now);
 }
 throw Error('Конфликт сохранения. Обновите лабораторию.');
}
// Both scheduler paths use one CAS for marks, exits, entries and the slot journal.
// A simultaneous pause or a duplicate invocation invalidates this entire attempt.
export async function observeAsymmetric(id,source,{store,fetcher,now=Date.now,inherit=false}){
 const key=labKey(id,source),prior=await store.get(key),start=now();
 let s=readLab(prior,inherit);
 const symbols=openSymbols(s),slot=s.enabled&&dueSlots(labSchedule(id,start),start).find(t=>t.at>s.lastAt);
 if(!symbols.length&&!slot&&prior!=null&&(!s.enabled||start-s.lastAttempt<900000))return {status:'waiting'};
 if(start<s.lastAttempt)return {status:'older'};
 const issues=[],api=symbol=>market({symbol,source},fetcher,now);
 // Deduplicate each symbol across all five accounts. Always service exits, even on pause.
 const books={};
 await batches(symbols,async sym=>{
  try{
   const b=await api(sym).depth(),at=now();
   checkBook(b,source,sym,at);books[sym]={b,at};
  }catch{issues.push('book:'+sym);}
 });
 for(const sym of symbols){
  if(books[sym]){
   try{s=settleLab(s,sym,books[sym].b,books[sym].at);continue;}
   catch{issues.push('depth:'+sym);}
  }
  for(const a of Object.values(s.accounts))for(const p of a.positions)if(p.symbol===sym){p.mark=null;p.markAt=0;}
 }
 markLab(s,now());
 if(slot){
  let stage='clock';
  try{
   const m=api(slot.symbol),clock=await m.time();
   if(clock<slot.at||clock>=slot.at+60000)throw Error('Outside window');
   const end=Math.floor(clock/five.step)*five.step,from=end-49*five.step;
   const history=async a=>verifyRows(await a.candles(five,from,end),five,from,end);
   stage='history';
   const rows=await history(m),corr={};
   await batches(openSymbols(s).filter(sym=>sym!==slot.symbol),async sym=>{
    try{corr[sym]=correlation(rows,await history(api(sym)));}catch{corr[sym]=null;}
    if(corr[sym]==null)issues.push('correlation:'+sym);
   });
   stage='book';
   const book=await m.depth(),at=now();
   checkBook(book,source,slot.symbol,at);
   stage='window';
   if(at<slot.at||at>=slot.at+60000||at<end||at>=end+five.step)throw Error('Expired slot');
   const candles=rows.map(r=>({high:r[2],low:r[3],close:r[4],volume:r[5]}));
   const observation=liquiditySnapshot(candles,book);
   stage='depth';
   s=enterLab(s,slot,observation,book,at,corr);
   if(s.lastSlot!==slot.id)throw Error('Not recorded');
  }catch{issues.push(stage+':'+slot.symbol);}
 }
 s.lastAttempt=now();s.issues=issues;s.errors+=Number(issues.length>0);
 markLab(s,s.lastAttempt);
 readLab(s);
 if(!(await store.compareAndSwap(key,prior,compact(s))).ok)return {status:'conflict'};
 return {status:issues.length?'partial':slot?'recorded':symbols.length?'marked':'waiting',open:openSymbols(s).length};
}
