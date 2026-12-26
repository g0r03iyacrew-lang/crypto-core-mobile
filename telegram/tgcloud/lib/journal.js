// The tail is committed atomically with balances. Archive only whole pages already
// present in a committed snapshot, never events from a losing CAS writer.
const PAGE=24;
const pageKey=(key,i)=>key+':j54:'+i;
const fields=o=>o?{event:o.event,volume:o.volume,spread:o.spread,imbalance:o.imbalance,location:o.location}:{};
const entry=(strategy,p,o)=>({kind:'entry',strategy,at:p.opened,symbol:p.symbol,entry:p.entry,qty:p.qty,cost:p.cost,
 fees:p.entryFee,horizon:p.horizon,expires:p.expires,...fields(o)});
const exit=(strategy,t)=>({kind:'exit',strategy,...t});
function skip(strategy,reason,o,horizon,links){
 const known=Object.values(links||{}).filter(Number.isFinite);
 return {kind:'skip',strategy,reason,at:o.at,symbol:o.symbol,horizon,...fields(o),corr:known.length?Math.max(...known):null};
}
// Only migrate saved records. A 5.3.3 closing record includes the original entry
// time and price but may lack quantity, fee split and horizon.
export function journal(s){
 if(s.journal){
  const j=s.journal;
  if(!Number.isSafeInteger(j.n)||!Array.isArray(j.tail)||j.n<j.tail.length||(j.n-j.tail.length)%PAGE||
    j.tail.some((r,i)=>r.seq!==j.n-j.tail.length+i+1))throw Error('Повреждён журнал');
  return j;
 }
 const rows=[];
 for(const [id,a] of Object.entries(s.accounts)){
  for(const t of a.trades)rows.push(exit(id,t));
  for(const p of a.positions)rows.push(entry(id,p,s.observations.find(o=>o.at===p.opened&&o.symbol===p.symbol)));
 }
 for(const o of s.observations)for(const [id,reason] of Object.entries(o.decisions)){
  if(reason!=='open')rows.push(skip(id,reason,o));
 }
 rows.sort((a,b)=>a.at-b.at);
 return {n:rows.length,tail:rows.map((r,i)=>({...r,seq:i+1,imported:true}))};
}
export function activity(before,after,slot,at){
 const rows=[];
 for(const [id,a] of Object.entries(after.accounts)){
  const old=before.accounts[id],count=a.closed-old.closed;
  if(count)for(const t of a.trades.slice(-count))rows.push(exit(id,t));
 }
 if(slot&&after.lastSlot===slot.id&&before.lastSlot!==slot.id){
  const o=after.observations.at(-1);
  for(const [id,reason] of Object.entries(o.decisions)){
   const a=after.accounts[id];
   if(reason==='open')rows.push({...entry(id,a.positions.at(-1),o),cash:a.cash});
   else rows.push(skip(id,reason,o,slot.horizon,Object.fromEntries(a.positions.map(p=>[p.symbol,o.corr[p.symbol]]))));
  }
 }
 const prev=before.issues||[],now=after.issues;
 if(now.length&&now.slice().sort().join()!==prev.slice().sort().join()){
  for(const msg of now)if(!prev.includes(msg)){
   const [reason,symbol]=msg.split(':');rows.push({kind:'error',at,symbol,reason});
  }
 }else if(!now.length&&prev.length&&(slot||Object.values(before.accounts).some(a=>a.positions.length)))rows.push({kind:'recovery',at});
 return rows.sort((a,b)=>a.at-b.at);
}
export async function commitLab(store,key,prior,before,state,events){
 const {n,tail}=journal(before);
 let archived=n-tail.length,offset=0;
 while(offset+PAGE<=tail.length){
  const part=tail.slice(offset,offset+PAGE),k=pageKey(key,archived/PAGE);
  const added=await store.compareAndSwap(k,null,part);
  if(!added.ok){
   const old=await store.get(k);
   if(!Array.isArray(old)||old.length!==PAGE||old.some((v,i)=>v.seq!==part[i].seq||v.at!==part[i].at||v.kind!==part[i].kind||v.strategy!==part[i].strategy))
    throw Error('Несовпадение архива сделок');
  }
  archived+=PAGE;offset+=PAGE;
 }
 state.journal={n:n+events.length,tail:tail.slice(offset).concat(events.map((r,i)=>({...r,seq:n+i+1})))};
 // Short summaries are independent of the permanent ledger.
 state.observations=state.observations.slice(-10);
 for(const a of Object.values(state.accounts))a.trades=a.trades.slice(-2);
 if(JSON.stringify(state).length>56000)throw Error('Превышен размер пакета истории');
 return (await store.compareAndSwap(key,prior,JSON.parse(JSON.stringify(state)))).ok;
}
export async function history(store,key,s,input={}){
 const {n,tail}=journal(s),start=n-tail.length;
 const {strategy='',symbol='',kind='all',before=n+1}=input;
 if(!Number.isSafeInteger(before)||before<1||before>n+1||
   typeof strategy!=='string'||strategy&&strategy!=='series'&&!Object.hasOwn(s.accounts,strategy)||
   typeof symbol!=='string'||symbol&&!/^[A-Z0-9]{2,12}USDT$/.test(symbol)||
   !['all','trades','entry','exit','skip','system'].includes(kind))throw Error('Проверьте фильтры журнала');
 const rows=[];
 let cursor=before-1,reads=0;
 while(cursor>0&&rows.length<PAGE){
  let page=tail,base=start;
  if(cursor<=start){
   if(reads++>=4)break;
   const pageId=Math.floor((cursor-1)/PAGE);
   page=await store.get(pageKey(key,pageId));base=pageId*PAGE;
   if(!Array.isArray(page)||page.length!==PAGE)throw Error('Страница истории временно недоступна');
  }
  while(cursor>base&&rows.length<PAGE){
   const row=page[cursor-base-1];
   if(row?.seq!==cursor)throw Error('Нарушена последовательность журнала');
   cursor--;
   if(strategy&&row.strategy!==strategy||symbol&&row.symbol!==symbol)continue;
   if(kind==='trades'?!['entry','exit'].includes(row.kind):kind==='system'?['entry','exit','skip'].includes(row.kind):kind!=='all'&&kind!==row.kind)continue;
   rows.push(row);
  }
 }
 return {rows,next:cursor?cursor+1:null,total:n};
}
