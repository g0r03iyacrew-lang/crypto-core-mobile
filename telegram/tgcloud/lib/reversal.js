// Independent PAPER series. Only public spot depth is used. A short is a
// synthetic, linear position: no borrow, derivatives API or exchange orders.
import {RULES} from './asymmetric_paper.js';
import {universe} from './time_distribution.js';

const fee=RULES.feePct/100,slip=RULES.slipPct/100;
const sum=(list,fn)=>list.reduce((v,p)=>v+fn(p),0);
const sign=side=>side==='long'?1:-1;
const clone=x=>JSON.parse(JSON.stringify(x));
export function emptySeries(){
 return {number:0,version:0,net:0,closed:0,legs:[],paused:false};
}
export function checkSetup({symbol,side,step,third}){
 if(!universe.includes(symbol)||!['long','short'].includes(side)||
   !Number.isFinite(step)||step<0.1||step>99||!['between','return','step'].includes(third))
  throw Error('Проверьте пару, направление и шаг от 0,1 до 99%.');
}
export function seriesView(state,now){
 const s=state||emptySeries(),active=!!s.legs.length;
 const fresh=active&&!s.issue&&s.markAt<=now&&now-s.markAt<=120000;
 const legs=s.legs.map(p=>({...p,pnl:fresh?p.pnl:null,exit:fresh?p.exit:null,fees:fresh?p.fees:null}));
 const pnl=fresh?sum(legs,p=>p.pnl):active?null:0;
 const capital=RULES.capital+s.net;
 return {...s,legs,active,capital,pnl,equity:pnl==null?null:capital+pnl,
  reserved:sum(legs,p=>p.cost),mid:fresh?s.mid:null,fresh,base:RULES.size};
}
// Consume each price level once. Entries target a quote notional; exits dispose
// of a fixed base quantity. Include the same per-side slippage as the five tests.
function fill(book,buy,amount,byQuote){
 const levels=buy?book.asks:book.bids;
 let left=amount,qty=0,value=0;
 for(const [raw,available] of levels){
  const price=raw*(buy?1+slip:1-slip),take=Math.min(available,byQuote?left/price:left);
  qty+=take;value+=take*price;left-=byQuote?take*price:take;
  if(left<=amount*1e-12)break;
 }
 if(!(qty>0&&Number.isFinite(value)&&value>0&&left<=amount*1e-10))throw Error('Недостаточная глубина стакана');
 return {price:value/qty,qty};
}
function mark(s,book,now){
 // Two same-side legs share the executable depth, including on manual close.
 for(const side of ['long','short']){
  const group=s.legs.filter(p=>p.side===side);
  if(!group.length)continue;
  const {price}=fill(book,side==='short',sum(group,p=>p.qty),false);
  for(const p of group){
   p.exit=price;p.fees=p.entryFee+p.qty*price*fee;
   p.pnl=sign(p.side)*(price-p.entry)*p.qty-p.fees;
  }
 }
 s.mid=(book.ask+book.bid)/2;s.markAt=now;s.bookAt=book.ts;s.issue=null;
}
const common=(s,at)=>({strategy:'series',series:s.number,symbol:s.symbol,at,step:s.step,third:s.third,mid:s.mid});
function enter(s,book,now,reason){
 const index=s.legs.length+1;
 if(index>3)throw Error('Серия уже заполнена');
 const side=index===2?(s.side==='long'?'short':'long'):s.side;
 const cost=RULES.size*index;
 const {price,qty}=fill(book,side==='long',cost,true);
 const leg={index,side,cost,qty,entry:price,opened:now,entryFee:cost*fee};
 s.legs.push(leg);
 mark(s,book,now);
 if(RULES.capital+s.net+sum(s.legs,p=>p.pnl)<sum(s.legs,p=>p.cost))throw Error('Недостаточно виртуальных средств');
 s.version++;
 return {...common(s,now),kind:'entry',reason,leg:index,side,cost,qty,entry:price,fees:leg.entryFee};
}
export function beginSeries(previous,config,book,now){
 const prev=previous||emptySeries();
 if(prev.legs.length)throw Error('Сначала закройте текущую серию');
 checkSetup(config);
 if(book.symbol!==config.symbol)throw Error('Не совпадает пара стакана');
 if(RULES.capital+prev.net<RULES.size*6*(1+fee))throw Error('Не хватает средств на три входа');
 const {side,symbol,step,third}=config;
 const s={number:prev.number+1,version:prev.version,net:prev.net,closed:prev.closed,legs:[],
  side,symbol,step,third,paused:false};
 const first=enter(s,book,now,'manualEntry');
 s.trigger=s.legs[0].entry*(1-sign(side)*step/100);
 return {state:s,events:[first]};
}
function trigger(s,mid){
 if(s.paused||s.legs.length>=3)return null;
 const [a,b]=s.legs,d=sign(a.side);
 if(!b)return d*(mid-s.trigger)<=0?'adverse':null;
 const back=d*(mid-b.entry);
 if(s.third==='return')return d*(mid-a.entry)>=0?'return':null;
 if(s.third==='step')return back>=b.entry*s.step/100?'step':null;
 // A return between entry prices puts both opposing legs under water.
 return back>0&&d*(mid-a.entry)<0&&d*(mid-s.mid)>0?'between':null;
}
export function updateSeries(prev,book,now,close=false){
 if(!prev?.legs.length)throw Error('Нет открытой серии');
 if(now<prev.markAt||book.ts<prev.bookAt||book.symbol!==prev.symbol)throw Error('Нужен новый стакан');
 const s=clone(prev);
 const reason=!close&&now>prev.markAt&&book.ts>prev.bookAt&&trigger(prev,(book.ask+book.bid)/2);
 mark(s,book,now);
 if(close){
  const pnl=sum(s.legs,p=>p.pnl);
  const events=s.legs.map(p=>({...common(s,now),kind:'exit',reason:'seriesClose',leg:p.index,
   side:p.side,entry:p.entry,opened:p.opened,exit:p.exit,qty:p.qty,cost:p.cost,fees:p.fees,pnl:p.pnl,seriesNet:pnl,lastLeg:p.index===s.legs.length}));
  s.net+=pnl;s.closed++;s.lastNet=pnl;s.closedAt=now;s.version++;s.legs=[];s.paused=false;
  return {state:s,events};
 }
 if(reason){
  const next=clone(s);
  try{return {state:next,events:[enter(next,book,now,reason)]};}
  catch{
   s.issue='capacity';
   return {state:s,events:prev.issue===s.issue?[]:[{...common(s,now),kind:'skip',reason:s.issue}]};
  }
 }
 return {state:s,events:prev.issue?[{...common(s,now),kind:'recovery'}]:[]};
}
export function pauseSeries(prev,paused,now){
 if(!prev?.legs.length||prev.legs.length>=3||prev.paused===paused)throw Error('Обновите состояние серии');
 const state={...prev,paused,version:prev.version+1};
 return {state,events:[{...common(state,now),kind:paused?'freeze':'resume'}]};
}
