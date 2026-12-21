/* CRYPTO CORE 3.8: deterministic, local-only paper accounting. No network or order API. */
'use strict';
globalThis.Paper38=(()=>{
 const KEYS=['manual','model','mtf'],SRC=['global','eu','binance'],STEP=300000,MAX_LOG=300;
 const isNum=n=>typeof n==='number'&&Number.isFinite(n),positive=n=>isNum(n)&&n>0,validSymbol=s=>typeof s==='string'&&/^[A-Z0-9]{2,12}USDT$/.test(s);
 const defaults=Object.freeze({capital:1000,size:100,feePct:.1,stopPct:1,takePct:2});
 function config(c){if(!c||!positive(c.capital)||c.capital<10||c.capital>1e8||!positive(c.size)||c.size<1||c.size>c.capital||!isNum(c.feePct)||c.feePct<0||c.feePct>5||!positive(c.stopPct)||c.stopPct>50||!positive(c.takePct)||c.takePct>100)throw Error('Проверьте капитал, размер, комиссию и границы риска');return {...c};}
 const wallet=c=>({cash:c,realized:0,fees:0,closed:0,wins:0,peak:c,drawdown:0,marks:0,position:null});
 function create(c=defaults,t=Date.now()){c=config(c);return{schema:1,revision:0,created:t,cfg:c,wallets:Object.fromEntries(KEYS.map(k=>[k,wallet(c.capital)])),run:null,log:[],events:[]};}
 const marketOK=(s,p)=>SRC.includes(s)&&validSymbol(p);
 function validState(s){
  if(!s||s.schema!==1||!Number.isInteger(s.revision)||s.revision<0||!positive(s.created)||!Array.isArray(s.log)||s.log.length>MAX_LOG||!Array.isArray(s.events)||s.events.length>100)throw Error('Повреждён учебный журнал');
  config(s.cfg);for(const k of KEYS){const w=s.wallets?.[k];if(!w||!['cash','realized','fees','closed','wins','peak','drawdown','marks'].every(a=>isNum(w[a]))||w.cash<0||w.fees<0||w.peak<s.cfg.capital||w.drawdown<0||w.drawdown>1||![w.closed,w.wins,w.marks].every(x=>Number.isInteger(x)&&x>=0)||w.wins>w.closed)throw Error('Повреждён учебный счёт');
   const p=w.position;if(p!==null&&(!p||!marketOK(p.source,p.symbol)||!['qty','price','cost','fee','opened','stop','take','slip','bid','ask'].every(a=>isNum(p[a]))||p.qty<=0||p.price<=0||p.cost<=0||p.fee<0||p.stop<=0||p.take<=p.price||p.stop>=p.price||p.opened<=0||(p.due!==null&&!positive(p.due))))throw Error('Повреждена учебная позиция');
   if(Math.abs(w.cash-s.cfg.capital-w.realized+(p?.cost||0))>Math.max(1e-6,s.cfg.capital*1e-10))throw Error('Нарушена сверка учебного баланса');
  }
  if(!s.log.every(x=>x&&KEYS.includes(x.k)&&['buy','sell'].includes(x.kind)&&marketOK(x.source,x.symbol)&&positive(x.at)&&positive(x.price)&&positive(x.qty)&&isNum(x.fee)&&x.fee>=0&&isNum(x.net)&&isNum(x.slip)&&typeof x.reason==='string'&&Array.isArray(x.events)&&(x.kind==='buy'||isNum(x.pnl))))throw Error('Повреждены записи сделок');
  if(!s.events.every(x=>x&&typeof x.id==='string'&&typeof x.title==='string'&&x.title.length<=160&&typeof x.url==='string'&&['positive','negative','neutral','uncertain'].includes(x.impact)&&positive(x.observed)))throw Error('Повреждены записи новостей');
  if(s.run&&(!marketOK(s.run.source,s.run.symbol)||typeof s.run.enabled!=='boolean'||!positive(s.run.started)||!isNum(s.run.lastAnchor)||!Number.isInteger(s.run.observed)||s.run.observed<0))throw Error('Повреждён тест стратегий');
  return s;
 }
 function fresh(b,source,symbol,now=Date.now()){
  return !!(b&&marketOK(source,symbol)&&b.source===source&&b.symbol===symbol&&positive(b.received)&&positive(b.ts)&&isNum(b.latency)&&b.latency>=0&&b.latency<=10000&&now>=b.received-2000&&now-b.received<=12000&&Math.abs(now-b.ts)<=15000&&positive(b.bid)&&positive(b.ask)&&b.ask>=b.bid&&Array.isArray(b.bids)&&b.bids.length&&Array.isArray(b.asks)&&b.asks.length&&b.bid===b.bids[0][0]&&b.ask===b.asks[0][0]&&[b.bids,b.asks].every((l,k)=>l.every((r,i)=>Array.isArray(r)&&positive(r[0])&&isNum(r[1])&&r[1]>=0&&(!i||(k?r[0]>l[i-1][0]:r[0]<l[i-1][0])))));
 }
 function walkBuy(book,budget,feePct){const f=feePct/100,notional=budget/(1+f);let left=notional,qty=0,cost=0;for(const [p,q] of book.asks){const take=Math.min(q,left/p);qty+=take;cost+=take*p;left-=take*p;if(left<=1e-9)break;}if(!positive(qty)||left>Math.max(1e-8,notional*1e-10))throw Error('Недостаточная видимая ликвидность покупки');const price=cost/qty;return{qty,price,notional:cost,fee:cost*f,total:cost*(1+f),slip:(price/book.ask-1)*100};}
 function walkSell(book,qty,feePct){let left=qty,gross=0;for(const [p,q] of book.bids){const take=Math.min(q,left);gross+=take*p;left-=take;if(left<=qty*1e-12)break;}if(!positive(gross)||left>qty*1e-10)throw Error('Недостаточная видимая ликвидность продажи');const price=gross/qty;return{qty,price,notional:gross,fee:gross*feePct/100,total:gross*(1-feePct/100),slip:(1-price/book.bid)*100};}
 function log(s,x){s.log.push(x);if(s.log.length>MAX_LOG)s.log.shift();}
 function eventIds(s,at){return s.events.filter(e=>e.observed<=at&&e.observed>=at-86400000).map(e=>e.id).slice(-10);}
 function open(s,k,b,budget,now,decision='manual',due=null,anchor=null){
  const w=s.wallets[k];if(!w||w.position)throw Error('Сначала закройте текущую позицию');if(!fresh(b,b?.source,b?.symbol,now))throw Error('Нужен новый снимок стакана');if(!positive(budget)||budget<1||budget>w.cash)throw Error('Недостаточно виртуальных средств');
  if(due!==null&&(!positive(due)||due<=now))throw Error('Горизонт прогноза уже истёк');
  const fill=walkBuy(b,budget,s.cfg.feePct);if(fill.total>w.cash+1e-8)throw Error('Недостаточно виртуальных средств');const p={source:b.source,symbol:b.symbol,qty:fill.qty,price:fill.price,cost:fill.total,fee:fill.fee,opened:now,stop:fill.price*(1-s.cfg.stopPct/100),take:fill.price*(1+s.cfg.takePct/100),due,decision,anchor,slip:fill.slip,bid:b.bid,ask:b.ask,bookAt:b.ts,events:eventIds(s,now)};
  w.cash=Math.max(0,w.cash-fill.total);w.fees+=fill.fee;w.position=p;log(s,{kind:'buy',k,at:now,source:b.source,symbol:b.symbol,price:p.price,qty:p.qty,fee:p.fee,net:-p.cost,slip:p.slip,reason:decision,bookAt:b.ts,events:p.events});return p;
 }
 function close(s,k,b,now,reason='manual'){
  const w=s.wallets[k],p=w?.position;if(!p)throw Error('Нет открытой позиции');if(!fresh(b,p.source,p.symbol,now))throw Error('Нужен свежий стакан той же пары и биржи');const fill=walkSell(b,p.qty,s.cfg.feePct),pnl=fill.total-p.cost;
  w.cash+=fill.total;w.fees+=fill.fee;w.realized+=pnl;w.closed++;if(pnl>0)w.wins++;w.position=null;log(s,{kind:'sell',k,at:now,source:p.source,symbol:p.symbol,price:fill.price,qty:p.qty,fee:fill.fee,net:fill.total,pnl,slip:fill.slip,reason,bookAt:b.ts,events:eventIds(s,now)});return pnl;
 }
 function equity(s,k,b,now){const w=s.wallets[k],p=w.position;if(!p)return w.cash;if(!fresh(b,p.source,p.symbol,now))return null;try{return w.cash+walkSell(b,p.qty,s.cfg.feePct).total;}catch{return null;}}
 function findExit(p,b,now){if(!fresh(b,p.source,p.symbol,now))return null;if(b.bid<=p.stop)return 'stop';if(b.bid>=p.take)return 'take';if(p.due!==null&&now>=p.due)return 'horizon';return null;}
 function updateMarks(s,b,now){let changed=false;for(const k of KEYS){const w=s.wallets[k],v=equity(s,k,b,now);if(v===null)continue;if(w.position||w.closed){const peak=Math.max(w.peak,v),dd=Math.max(w.drawdown,(peak-v)/peak);if(peak!==w.peak||dd!==w.drawdown){w.peak=peak;w.drawdown=dd;changed=true;}if(w.position){w.marks++;changed=true;}}}return changed;}
 function start(s,source,symbol,now,anchor){if(!marketOK(source,symbol))throw Error('Выберите рынок');if(s.run&&(s.run.source!==source||s.run.symbol!==symbol))throw Error('Для другой пары начните новый тест; текущие результаты сохраняются до сброса');if(s.run?.enabled)return false;const last=Math.max(Math.floor(now/STEP)*STEP,anchor||0,s.run?.lastAnchor||0);s.run={source,symbol,started:s.run?.started||now,enabled:true,lastAnchor:last,observed:s.run?.observed||0};return true;}
 function stop(s){if(!s.run?.enabled)return false;s.run.enabled=false;return true;}
 function tick(s,ctx,now){const {book:b,source,symbol,forecast,agreement}=ctx;if(!fresh(b,source,symbol,now))return{changed:false,notes:[]};let changed=false;const notes=[];
   for(const k of KEYS){const p=s.wallets[k].position;if(!p)continue;const why=findExit(p,b,now);if(why)try{close(s,k,b,now,why);changed=true;notes.push(k+': '+why);}catch(e){notes.push(k+': '+e.message);}}
   const run=s.run;if(run?.enabled&&run.source===source&&run.symbol===symbol&&forecast&&positive(forecast.anchor)&&forecast.anchor>run.lastAnchor&&forecast.anchor<=now&&now<forecast.anchor+STEP&&now<forecast.anchor+15*60000){
    const r=forecast.results?.find(x=>x.horizon===15);if(r){run.lastAnchor=forecast.anchor;run.observed++;changed=true;const ok=r.usable===true&&Array.isArray(r.p)&&r.p.length===3&&r.p.every(x=>isNum(x)&&x>=0&&x<=1)&&Math.abs(r.p.reduce((a,b)=>a+b,0)-1)<1e-6&&r.p[0]>r.p[1]&&r.p[0]>r.p[2];const mtf=!!(agreement&&!agreement.conflict&&['up','leanUp'].includes(agreement.key)&&agreement.available===5);
      for(const k of ['model','mtf']){if(!ok||(k==='mtf'&&!mtf)||s.wallets[k].position)continue;try{open(s,k,b,s.cfg.size,now,k==='model'?'model15':'model15+mtf',forecast.anchor+15*60000,forecast.anchor);notes.push(k+': вход');}catch(e){notes.push(k+': '+e.message);}}}
   }changed=updateMarks(s,b,now)||changed;return{changed,notes};
 }
 function addEvent(s,title,url,impact,now){title=String(title).trim();let parsed;try{parsed=new URL(url)}catch{throw Error('Добавьте прямую ссылку на источник');}if(!title||title.length>160||parsed.protocol!=='https:'||parsed.username||parsed.password||!['positive','neutral','negative','uncertain'].includes(impact))throw Error('Проверьте заголовок, HTTPS-ссылку и оценку');if(s.events.some(e=>e.url===parsed.href))throw Error('Событие с такой ссылкой уже записано');s.events.push({id:String(now)+'-'+(s.revision+1),title,url:parsed.href,impact,observed:now});if(s.events.length>100)s.events.shift();}
 return Object.freeze({KEYS,defaults,create,config,validState,fresh,walkBuy,walkSell,open,close,equity,findExit,tick,start,stop,addEvent});
})(); 
