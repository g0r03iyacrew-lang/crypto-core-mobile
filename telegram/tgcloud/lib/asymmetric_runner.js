import {beginSeries,updateSeries,pauseSeries,seriesView,checkSetup} from './reversal.js';
import {Paper38 as P} from './paper.js';
import {commitLab,activity,journal} from './journal.js';
import {market} from './public-market.js';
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
function missed(id,s,now){
 const last=Math.max(s.since||0,s.lastAttempt||0);
 if(!s.enabled||!last||last>=now)return [];
 const events=[];
 if(last<now-day)events.push({kind:'gap',at:now-day,from:last});
 for(const plan of [labSchedule(id,now-day),labSchedule(id,now)]){
  for(const slot of plan){
   if(slot.at+60000<=Math.max(last,now-day)||slot.at+60000>now||slot.at<=s.lastAt||s.lastSlot===slot.id)continue;
   events.push({kind:'missed',at:slot.at+60000,symbol:slot.symbol,horizon:slot.horizon,reason:'window'});
  }
 }
 return events;
}
export function labView(id,source,s,now){
 const schedule=labSchedule(id,now);
 const next=schedule.find(t=>t.at+60000>now&&t.at>s.lastAt)??labSchedule(id,now+day)[0];
 const accounts=Object.fromEntries(Object.entries(s.accounts).map(([k,a])=>{
  const {trades,...summary}=a;
  return [k,{...summary,...metrics(a,now)}];
 }));
 return {source,at:now,enabled:s.enabled,legacy:!!s.legacy,accounts,schedule,next,series:seriesView(s.series,now),
  rules:RULES,historyCount:journal(s).n,observations:s.observations.filter(o=>schedule.some(t=>o.id===t.id)).map(o=>({id:o.id,opens:Object.values(o.decisions).filter(x=>x==='open').length})),lastAttempt:s.lastAttempt,issues:s.issues,errors:s.errors};
}
export async function setLab(store,id,source,enabled,now){
 const key=labKey(id,source);
 for(let i=0;i<3;i++){
  const prior=await store.get(key),s=readLab(prior);
  if(prior!=null&&s.enabled===enabled)return labView(id,source,s,now);
  const next={...s,enabled,since:now,accounts:JSON.parse(JSON.stringify(s.accounts))};
  const rows=[...missed(id,s,now),{kind:enabled?'start':'pause',at:now}];
  if(await commitLab(store,key,prior,s,next,rows))return labView(id,source,next,now);
 }
 throw Error('Конфликт сохранения. Обновите лабораторию.');
}
// Owner commands have their own version. An old close command cannot close a
// different series. Entries are never replayed on an ambiguous network error.
export async function controlSeries(id,source,input,{store,fetcher,now=Date.now,inherit=false}){
 const key=labKey(id,source),prior=await store.get(key),s=readLab(prior,inherit);
 const old=s.series;
 if(input.version!==(old?.version??0))throw Error('Состояние изменилось. Обновите лабораторию.');
 let result;
 if(input.action==='seriesPause'||input.action==='seriesResume'){
  result=pauseSeries(old,input.action==='seriesPause',now());
 }else{
  const open=input.action==='seriesOpen';
  if(!open&&input.action!=='seriesClose')throw Error('Неизвестная команда');
  if(open&&old?.legs.length)throw Error('Серия уже открыта');
  if(!open&&!old?.legs.length)throw Error('Нет открытой серии');
  if(open)checkSetup(input);
  const symbol=open?input.symbol:old.symbol;
  let book,at;
  try{
   book=await market({source,symbol},fetcher,now).depth();
   at=now();checkBook(book,source,symbol,at);
  }catch{throw Error('Нет свежего стакана. Повторите позже.');}
  result=open?beginSeries(old,input,book,at):updateSeries(old,book,at,true);
 }
 const next={...s,accounts:JSON.parse(JSON.stringify(s.accounts)),series:result.state};
 if(!await commitLab(store,key,prior,s,next,result.events))throw Error('Счёт обновился. Проверьте историю перед повтором.');
 return labView(id,source,next,now());
}
// Both scheduler paths use one CAS for marks, exits, entries and the slot journal.
// A simultaneous pause or a duplicate invocation invalidates this entire attempt.
export async function observeAsymmetric(id,source,{store,fetcher,now=Date.now,inherit=false,defer=null}){
 const key=labKey(id,source),prior=await store.get(key),start=now();
 const before=readLab(prior,inherit);
 let s=before;
 const normalSymbols=openSymbols(s),symbols=normalSymbols.slice(),slot=s.enabled&&dueSlots(labSchedule(id,start),start).find(t=>t.at>s.lastAt);
 const seriesSymbol=before.series?.legs.length?before.series.symbol:null;
 if(seriesSymbol&&!symbols.includes(seriesSymbol))symbols.push(seriesSymbol);
 if(!symbols.length&&!slot&&prior!=null&&(!s.enabled||start-s.lastAttempt<900000))return {status:'waiting'};
 if(start<s.lastAttempt)return {status:'older'};
 // Defer only a real entry window at a bar boundary, never idle minutes.
 if(defer&&slot&&start%300000<5000){
  try{await defer(Math.ceil((6000-start%60000)/1000));return {status:'queued'};}catch{}
 }
 const pending=missed(id,before,start);
 // Do not clone the journal or old summaries in each position calculation.
 const {journal:tail,...snapshot}=before;
 s=JSON.parse(JSON.stringify(snapshot));
 const issues=[],api=symbol=>market({symbol,source},fetcher,now);
 // Share one fresh snapshot per symbol across the accounts and optional series. Always service exits, even on pause.
 const books={};
 await batches(symbols,async sym=>{
  try{
   const b=await api(sym).depth(),at=now();
   checkBook(b,source,sym,at);books[sym]={b,at};
  }catch{if(normalSymbols.includes(sym))issues.push('book:'+sym);}
 });
 let seriesEvents=[];
 if(seriesSymbol){
  const quote=books[seriesSymbol];
  try{
   if(!quote)throw Error('No price');
   const result=updateSeries(before.series,quote.b,quote.at);
   s.series=result.state;seriesEvents=result.events;
  }catch{
   const reason=quote?'depth':'book';
   s.series.issue=reason;
   if(before.series.issue!==reason)seriesEvents.push({strategy:'series',series:s.series.number,
     symbol:seriesSymbol,kind:'error',reason,at:now()});
  }
 }
 for(const sym of normalSymbols){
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
   const history=a=>a.candles(five,from,end);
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
 const events=[...pending,...seriesEvents,...activity(before,s,slot,s.lastAttempt)].sort((a,b)=>a.at-b.at);
 if(!(await commitLab(store,key,prior,before,s,events)))return {status:'conflict'};
 return {status:issues.length||seriesSymbol&&s.series.issue?'partial':slot?'recorded':symbols.length?'marked':'waiting',open:openSymbols(s).length};
}
