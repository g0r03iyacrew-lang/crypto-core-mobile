// Paper research only. UTC schedule; no exchange orders.
export function dailySchedule(day, seed, {count=10, interval=120}={}){
 if(!/^\d{4}-\d{2}-\d{2}$/.test(day)||!Number.isInteger(count)||count<1||count>10||!Number.isInteger(interval)||interval<1||(count-1)*interval+59>=1440)throw new RangeError('Invalid schedule');
 const start=Date.parse(day+'T00:00:00Z');
 if(!Number.isFinite(start)||new Date(start).toISOString().slice(0,10)!==day)throw new RangeError('Invalid day');
 let hash=2166136261;
 for(const c of day+':'+String(seed)){hash=Math.imul(hash^c.charCodeAt(0),16777619)>>>0;}
 const minute=hash%60;
 return Array.from({length:count},(_,i)=>({id:day+':'+i,at:start+(minute+i*interval)*60000,index:i}));
}
export function dueSlots(schedule,now,processed=[],windowMs=60000){
 const done=new Set(processed);
 return schedule.filter(s=>s.at<=now&&now-s.at<windowMs&&!done.has(s.id));
}
export function allocateSlots(schedule,universe){
 const assets=[...new Set(universe.map(x=>String(x).trim().toUpperCase()).filter(Boolean))];
 return schedule.map((slot,i)=>({...slot,symbol:assets[i]||null,horizon:['scalp','day','swing','position'][i%4]}));
}

// Separate, repeatable random streams. A restart cannot redraw the control group.
export const universe='BTC ETH SOL XRP BNB DOGE ADA AVAX LINK LTC'.split(' ').map(x=>x+'USDT');
function shuffle(list,seed){
 let x=2166136261;
 for(const c of seed)x=Math.imul(x^c.charCodeAt(0),16777619)>>>0;
 if(!x)x=1;
 const a=list.slice();
 for(let i=a.length-1;i>0;i--){
  x^=x<<13;x^=x>>>17;x^=x<<5;
  const j=Math.floor((x>>>0)/4294967296*(i+1));
  [a[i],a[j]]=[a[j],a[i]];
 }
 return a;
}
export function labSchedule(id,now){
 const day=new Date(now).toISOString().slice(0,10),seed=day+':'+id;
 const plan=allocateSlots(dailySchedule(day,id),shuffle(universe,seed+':pairs'));
 const control=new Set(shuffle(plan.map(s=>s.id),seed+':control').slice(0,5));
 return plan.map(s=>({...s,control:control.has(s.id)}));
}
