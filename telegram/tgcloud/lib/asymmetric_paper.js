export const STRATEGIES=['random','reversal','breakout','sweep','hybrid'];
export const HOLD={scalp:1800000,day:14400000,swing:86400000,position:259200000};
export function initialLab(){return {accounts:Object.fromEntries(STRATEGIES.map(id=>[id,{cash:1000,positions:[],closed:0,wins:0,net:0}])),lastSlot:null};}
export function enterLab(previous,slot,obs,book,now){
 const s=JSON.parse(JSON.stringify(previous||initialLab()));
 if(s.lastSlot===slot.id)return s;
 if(obs.status!=='ready'||obs.book?.status!=='ready'||!Number.isFinite(book.ask)||book.ask<=0)return s;
 const e=obs.event,signals={random:slot.index%2===0,reversal:obs.range.location<=0.2,breakout:e==='breakout_up',sweep:e==='sweep_lower',hybrid:e==='sweep_lower'&&obs.relativeVolume>=1.5};
 for(const id of STRATEGIES){
  const a=s.accounts[id];
  if(!signals[id]||a.positions.length>=5||a.positions.some(p=>p.symbol===slot.symbol)||a.cash<20)continue;
  const cost=20,price=book.ask*1.0005,qty=cost/(price*1.001);
  a.cash-=cost;a.positions.push({symbol:slot.symbol,qty,cost,entry:price,opened:now,expires:now+HOLD[slot.horizon]});
 }
 s.lastSlot=slot.id;return s;
}
export function settleLab(previous,symbol,book,now){
 if(!previous||!Number.isFinite(book.bid)||book.bid<=0)return previous;
 const s=JSON.parse(JSON.stringify(previous));
 for(const a of Object.values(s.accounts)){
  a.positions=a.positions.filter(p=>{
   if(p.symbol!==symbol)return true;
   const price=book.bid*0.9995;
   if(now<p.expires&&price>p.entry*0.98&&price<p.entry*1.04)return true;
   const proceeds=p.qty*price*0.999,pnl=proceeds-p.cost;
   a.cash+=proceeds;a.closed++;a.wins+=Number(pnl>0);a.net+=pnl;return false;
  });
 }
 return s;
}
