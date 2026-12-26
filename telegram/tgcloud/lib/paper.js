// Spot depth and settlement primitives shared by the lab and legacy exits.
export const Paper38=(()=>{
 const SRC=['global','eu','binance'],MAX_LOG=300;
 const isNum=Number.isFinite,positive=x=>isNum(x)&&x>0;
 const marketOK=(s,p)=>SRC.includes(s)&&typeof p==="string"&&/^[A-Z0-9]{2,12}USDT$/.test(p);
 function fresh(b,source,symbol,now=Date.now()){
  return !!(b&&marketOK(source,symbol)&&b.source===source&&b.symbol===symbol&&positive(b.received)&&positive(b.ts)&&isNum(b.latency)&&b.latency>=0&&b.latency<=10000&&now>=b.received-2000&&now-b.received<=12000&&Math.abs(now-b.ts)<=15000&&positive(b.bid)&&positive(b.ask)&&b.ask>=b.bid&&Array.isArray(b.bids)&&b.bids.length&&Array.isArray(b.asks)&&b.asks.length&&b.bid===b.bids[0][0]&&b.ask===b.asks[0][0]&&[b.bids,b.asks].every((l,k)=>l.every((r,i)=>Array.isArray(r)&&positive(r[0])&&isNum(r[1])&&r[1]>=0&&(!i||(k?r[0]>l[i-1][0]:r[0]<l[i-1][0])))));
 }
 function walkBuy(book,budget,feePct){const f=feePct/100,notional=budget/(1+f);let left=notional,qty=0,cost=0;for(const [p,q] of book.asks){const take=Math.min(q,left/p);qty+=take;cost+=take*p;left-=take*p;if(left<=1e-9)break;}if(!positive(qty)||left>Math.max(1e-8,notional*1e-10))throw Error('Недостаточная видимая ликвидность покупки');const price=cost/qty;return{qty,price,notional:cost,fee:cost*f,total:cost*(1+f),slip:(price/book.ask-1)*100};}
 function walkSell(book,qty,feePct){let left=qty,gross=0;for(const [p,q] of book.bids){const take=Math.min(q,left);gross+=take*p;left-=take;if(left<=qty*1e-12)break;}if(!positive(gross)||left>qty*1e-10)throw Error('Недостаточная видимая ликвидность продажи');const price=gross/qty;return{qty,price,notional:gross,fee:gross*feePct/100,total:gross*(1-feePct/100),slip:(1-price/book.bid)*100};}
 function log(s,x){s.log.push(x);if(s.log.length>MAX_LOG)s.log.shift();}
 function eventIds(s,at){return s.events.filter(e=>e.observed<=at&&e.observed>=at-86400000).map(e=>e.id).slice(-10);}
 function close(s,k,b,now,reason='manual'){
  const w=s.wallets[k],p=w?.position;if(!p)throw Error('Нет открытой позиции');if(!fresh(b,p.source,p.symbol,now))throw Error('Нужен свежий стакан той же пары и биржи');const fill=walkSell(b,p.qty,s.cfg.feePct),pnl=fill.total-p.cost;
  w.cash+=fill.total;w.fees+=fill.fee;w.realized+=pnl;w.closed++;if(pnl>0)w.wins++;w.position=null;log(s,{kind:'sell',k,at:now,source:p.source,symbol:p.symbol,price:fill.price,qty:p.qty,fee:fill.fee,net:fill.total,pnl,slip:fill.slip,reason,bookAt:b.ts,events:eventIds(s,now)});return pnl;
 }
 function findExit(p,b,now){if(!fresh(b,p.source,p.symbol,now))return null;if(b.bid<=p.stop)return 'stop';if(b.bid>=p.take)return 'take';if(p.due!==null&&now>=p.due)return 'horizon';return null;}
 return {fresh,walkBuy,walkSell,close,findExit};
})();
