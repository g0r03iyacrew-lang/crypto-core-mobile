import {Paper38 as P} from './paper.js';

export const STRATEGIES=['random','reversal','breakout','sweep','hybrid'];
export const HOLD={scalp:1800000,day:14400000,swing:86400000,position:259200000};
export const RULES={capital:1000,size:20,limit:5,feePct:0.1,slipPct:0.05,stopPct:2,takePct:4,maxCorr:0.8};
const clone=x=>JSON.parse(JSON.stringify(x));
const positive=x=>Number.isFinite(x)&&x>0;
const slip=RULES.slipPct/100;
function account(){
 return {cash:RULES.capital,positions:[],closed:0,wins:0,net:0,fees:0,peak:RULES.capital,dd:0,trades:[],corrBlocks:0,byHorizon:{}};
}
export function initialLab(enabled=false){
 return {version:533,enabled,accounts:Object.fromEntries(STRATEGIES.map(id=>[id,account()])),
  lastSlot:null,lastAt:0,lastAttempt:0,observations:[],errors:0,issues:[]};
}
// Preserve 5.3.2 balances. Historical fees and drawdown cannot be reconstructed.
export function readLab(raw,enabled=false){
 if(raw==null)return initialLab(enabled);
 if(raw.version!=null&&raw.version!==533)throw Error('Unsupported lab state');
 const s={...initialLab(enabled),...clone(raw)};
 for(const id of STRATEGIES){
  const a=s.accounts[id];
  if(!a||![a.cash,a.net,a.wins,a.closed].every(Number.isFinite)||a.cash<0||!Array.isArray(a.positions)||
     a.positions.length>RULES.limit||a.positions.some(p=>![p.entry,p.qty,p.cost,p.opened,p.expires].every(positive)||
     !/^[A-Z0-9]{2,12}USDT$/.test(p.symbol))||
     Math.abs(a.cash+a.positions.reduce((v,p)=>v+p.cost,0)-RULES.capital-a.net)>0.00001)
   throw Error('Invalid paper balance');
  s.accounts[id]={...account(),...a};
 }
 if(!raw.version)s.legacy=true;
 return s;
}
export function openSymbols(s){
 return [...new Set(Object.values(s.accounts).flatMap(a=>a.positions.map(p=>p.symbol)))];
}
// Compare returns over the same 48 closed five-minute intervals, never price levels.
export function correlation(a,b){
 if(a?.length!==49||b?.length!==49)return null;
 let xx=0,yy=0,xy=0,mx=0,my=0;
 for(let i=0;i<49;i++){
  if(a[i][0]!==b[i][0]||!positive(a[i][4])||!positive(b[i][4]))return null;
  if(!i)continue;
  if(a[i][0]-a[i-1][0]!==300000)return null;
  const x=a[i][4]/a[i-1][4]-1,y=b[i][4]/b[i-1][4]-1;
  const dx=x-mx,dy=y-my;mx+=dx/i;my+=dy/i;
  xx+=dx*(x-mx);yy+=dy*(y-my);xy+=dx*(y-my);
 }
 const r=xy/Math.sqrt(xx*yy);
 return Number.isFinite(r)?Math.max(-1,Math.min(1,r)):null;
}
function sell(p,book){
 const fill=P.walkSell(book,p.qty,RULES.feePct);
 return {price:fill.price*(1-slip),value:fill.total*(1-slip),fee:fill.fee*(1-slip)};
}
export function metrics(a,now){
 const fresh=a.positions.every(p=>Number.isFinite(p.mark)&&p.markAt<=now&&now-p.markAt<=120000);
 const equity=fresh?a.positions.reduce((v,p)=>v+p.mark,a.cash):null;
 return {equity,unrealized:fresh?equity-RULES.capital-a.net:null,
  winRate:a.closed?a.wins/a.closed:null,expectancy:a.closed?a.net/a.closed:null};
}
export function markLab(s,now){
 for(const a of Object.values(s.accounts)){
  const {equity}=metrics(a,now);
  if(equity==null)continue;
  a.peak=Math.max(a.peak,equity);
  a.dd=Math.max(a.dd,100*(1-equity/a.peak));
 }
}
export function enterLab(previous,slot,obs,book,now,corr={}){
 const s=clone(previous||initialLab());
 if(!slot||!Object.hasOwn(HOLD,slot.horizon)||s.lastSlot===slot.id||s.lastAt>=slot.at||
    !Number.isFinite(slot.at)||now<slot.at||now>=slot.at+60000||
    obs?.status!=='ready'||obs.book?.status!=='ready'||!positive(book?.ask))return s;
 const e=obs.event,loc=obs.range.location;
 const signals={random:slot.control===true,reversal:Number.isFinite(loc)&&loc>=0&&loc<=0.2,
  breakout:e==='breakout_up',sweep:e==='sweep_lower',hybrid:e==='sweep_lower'&&obs.relativeVolume>=1.5};
 const fill=P.walkBuy(book,RULES.size,RULES.feePct);
 const entry=fill.price*(1+slip),qty=fill.qty/(1+slip);
 const decisions={};
 for(const id of STRATEGIES){
  const a=s.accounts[id],links=a.positions.map(p=>corr[p.symbol]);
  if(!signals[id])decisions[id]='skip';
  else if(a.positions.some(p=>p.symbol===slot.symbol))decisions[id]='duplicate';
  else if(a.positions.length>=RULES.limit||a.cash<RULES.size)decisions[id]='limit';
  else if(a.positions.some(p=>!Number.isFinite(p.mark)||now-p.markAt>120000)||links.some(v=>!Number.isFinite(v)))decisions[id]='missing';
  else if(links.some(v=>v>=RULES.maxCorr)){decisions[id]='correlated';a.corrBlocks++;}
  else {
   const p={symbol:slot.symbol,horizon:slot.horizon,qty,cost:RULES.size,entry,entryFee:fill.fee,
    opened:now,expires:now+HOLD[slot.horizon]};
   p.mark=sell(p,book).value;p.markAt=now;
   a.cash-=p.cost;a.fees+=fill.fee;a.positions.push(p);decisions[id]='open';
  }
 }
 s.lastSlot=slot.id;s.lastAt=slot.at;
 s.observations.push({id:slot.id,at:now,symbol:slot.symbol,event:e,volume:obs.relativeVolume,
  imbalance:obs.book.imbalance??null,spread:obs.book.spreadBps??null,location:loc,decisions,corr});
 s.observations=s.observations.slice(-20);
 return s;
}
export function settleLab(previous,symbol,book,now){
 if(!previous||!positive(book?.bid))return previous;
 const s=clone(previous);
 for(const a of Object.values(s.accounts)){
  a.positions=a.positions.filter(p=>{
   if(p.symbol!==symbol||now<=p.opened||now<=(p.markAt||0))return true;
   const {price,value,fee}=sell(p,book);
   p.mark=value;p.markAt=now;
   const reason=price<=p.entry*(1-RULES.stopPct/100)?'stop':price>=p.entry*(1+RULES.takePct/100)?'take':now>=p.expires?'time':null;
   if(!reason)return true;
   const pnl=value-p.cost;
   a.cash+=value;a.closed++;a.wins+=Number(pnl>0);a.net+=pnl;a.fees+=fee;
   if(p.horizon&&Object.hasOwn(HOLD,p.horizon)){
    const h=a.byHorizon[p.horizon]??={n:0,wins:0,net:0};h.n++;h.net+=pnl;h.wins+=Number(pnl>0);
   }
   a.trades.push({symbol,horizon:p.horizon,qty:p.qty,cost:p.cost,cash:a.cash,opened:p.opened,at:now,entry:p.entry,exit:price,pnl,reason,fees:p.entryFee==null?null:p.entryFee+fee});
   a.trades=a.trades.slice(-20);
   return false;
  });
 }
 return s;
}
