'use strict';
const assert=require('node:assert/strict');require('../engine-v36.js');require('../market-v36.js');const E=Engine36,M=Market36;
let checks=0;function ok(x,msg){assert.ok(x,msg);checks++}function eq(a,b){assert.deepEqual(a,b);checks++}
const anchor=Math.floor(Date.now()/E.STEP)*E.STEP-E.STEP;
function fixture(n=E.N){return Array.from({length:n},(_,i)=>{const a=100+Math.sin(i*.07)*2+Math.cos(i*.003)*7,open=a-.1,close=a,vol=200+20*Math.sin(i*.11);return[anchor-(n-i)*E.STEP,open,a+.3,a-.3,close,vol]})}
(async()=>{
 const r=fixture();eq(E.validate(r),true);assert.throws(()=>E.validate(r.slice(0,-1)));checks++;const bad=r.map(x=>[...x]);bad[3][0]+=E.STEP;assert.throws(()=>E.validate(bad));checks++;
 const a=E.vector(r,300);const b=r.map(x=>[...x]);b[301][4]=5000;eq(E.vector(b,300),a);eq(a.length,12);ok(a.every(Number.isFinite));
 const result=E.analyze(r);eq(result.results.length,4);eq(result.anchor,anchor);eq(result.count,E.N);
 for(const x of result.results){ok(x.trainLastLabel<x.tuneFirst);ok(x.tuneLastLabel<x.testFirst);ok(x.testCount>=60);ok(Math.abs(x.base.reduce((s,v)=>s+v,0)-1)<1e-10);ok(Object.values(x.holdout).every(v=>v>=0&&v<=2));eq(x.usable,Object.values(x.gate).every(Boolean));if(!x.usable)eq(x.p,null);else ok(Math.abs(x.p.reduce((s,v)=>s+v,0)-1)<1e-10);}
 const ctx=E.context(r);ok(ctx.rsi>=0&&ctx.rsi<=100);eq(ctx.timeframes.length,3);ok(ctx.timeframes.every(x=>x.low<=x.high));
 const j={anchor:r[100][0]+E.STEP,horizon:15,reference:r[100][4],p:[.5,.3,.2]};const outcome=E.settle(j,r);eq(outcome.actualPrice,r[103][4]);eq(E.settle({...j,anchor:result.anchor},r),null);ok(outcome.brier>=0);
 const req=[];const mock=async(u,opt)=>{const url=new URL(u);req.push([url,opt]);const s=url.searchParams,p=url.pathname;let result;
  if(p.endsWith('/time'))result={timeSecond:String(Math.floor(Date.now()/1000))};
  else if(p.endsWith('/kline')){const end=+s.get('end'),n=+s.get('limit');result={symbol:s.get('symbol'),list:r.filter(a=>a[0]<=end).slice(-n).reverse().map(a=>a.map(String))}}
  else if(p.endsWith('/tickers'))result={list:[{symbol:'BTCUSDT',lastPrice:'101',price24hPcnt:'0.015',turnover24h:'1000',bid1Price:'100',ask1Price:'102'}]};
  else if(p.endsWith('/orderbook'))result={s:'BTCUSDT',b:[['100','10']],a:[['100.2','10']],ts:Date.now()};
  else throw Error('unexpected path');return{ok:true,json:async()=>({retCode:0,result,time:Date.now()})};
 };
 const api=M.make('eu',mock);ok(await api.time()>0);const t=await api.tickers(['BTCUSDT']);eq(t.BTCUSDT.change,1.5);const d=await api.depth('BTCUSDT');ok(d.spread>0&&d.imbalance>0);
 const history=await api.history('BTCUSDT',anchor,E.N);eq(history,r);const before=req.length;eq(await api.history('BTCUSDT',anchor,E.N,history),history);eq(req.length,before);
 const short=await api.history('BTCUSDT',anchor,360);eq(short,r.slice(-360));ok(req.every(([u,o])=>u.origin==='https://api.bybit.eu'&&o.method==='GET'&&o.credentials==='omit'&&o.redirect==='error'&&!o.headers));
 const bn=await M.make('binance',async(u,o)=>({ok:true,json:async()=>[{symbol:'BTCUSDT',lastPrice:'123',priceChangePercent:'-2.5',quoteVolume:'100',bidPrice:'122',askPrice:'124',closeTime:Date.now()}]})).tickers(['BTCUSDT']);eq(bn.BTCUSDT.change,-2.5);
 assert.throws(()=>M.make('testnet'));checks++;
 await assert.rejects(()=>api.candles('https://evil',anchor,1));checks++;
 await assert.rejects(()=>M.make('global',async()=>({ok:false,status:403})).time(),/403/);checks++;
 await assert.rejects(()=>M.make('global',async()=>({ok:true,json:async()=>({retCode:10006})})).time(),/10006/);checks++;
 await assert.rejects(()=>M.make('eu',async()=>({ok:true,json:async()=>({retCode:0,result:{symbol:'BTCUSDT',list:[]}})})).history('BTCUSDT',anchor,3),/свеча/);checks++;
 const ctr=new AbortController();ctr.abort();await assert.rejects(()=>api.time(ctr.signal));checks++;
 console.log('PASS',checks,'unit/integration assertions; generated test fixtures only.');
})().catch(e=>{console.error(e);process.exit(1)});
