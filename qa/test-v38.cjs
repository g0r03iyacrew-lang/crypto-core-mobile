'use strict';
const assert=require('node:assert/strict');require('../paper-v38.js');const P=globalThis.Paper38;
let count=0;function eq(a,b){assert.deepEqual(a,b);count++}function ok(a){assert.ok(a);count++}function near(a,b,epsilon=1e-8){assert.ok(Math.abs(a-b)<epsilon, a+' != '+b);count++}function bad(f,re){assert.throws(f,re);count++}
const t=1800000000000,src='binance',sym='BTCUSDT';
function book(at=t,bid=99.9,ask=100){return{source:src,symbol:sym,received:at,ts:at,latency:50,bid,ask,bids:[[bid,.5],[bid-1,4]],asks:[[ask,.5],[ask+1,4]]};}
const b=book(),cfg={capital:1000,size:100,feePct:.1,stopPct:1,takePct:2},a=P.create(cfg,t);
eq(P.validState(a),a);eq(a.wallets.manual.cash,1000);eq(a.wallets.model.cash,1000);eq(a.wallets.mtf.cash,1000);
for(const c of [{...cfg,capital:0},{...cfg,size:1001},{...cfg,feePct:-1},{...cfg,stopPct:0},{...cfg,takePct:101},{...cfg,size:'100'}])bad(()=>P.create(c),/Проверьте/);
ok(P.fresh(b,src,sym,t));ok(!P.fresh(b,'global',sym,t));ok(!P.fresh(b,src,'ETHUSDT',t));ok(!P.fresh(b,src,sym,t+12001));ok(!P.fresh(b,src,sym,t-2001));ok(!P.fresh({...b,ts:t-15001},src,sym,t));ok(!P.fresh({...b,latency:10001},src,sym,t));ok(!P.fresh({...b,ask:98},src,sym,t));ok(!P.fresh({...b,asks:[[100,.5],[99,4]]},src,sym,t));ok(!P.fresh({...b,bids:[[99,.5],[98,-1]]},src,sym,t));ok(!P.fresh({...b,bids:[]},src,sym,t));
const fill=P.walkBuy(b,100,.1);near(fill.total,100);ok(fill.qty<1);ok(fill.price>100);near(fill.fee,100/1.001*.001);ok(fill.slip>0);
const p=P.open(a,'manual',b,100,t);near(a.wallets.manual.cash,900);eq(a.wallets.model.cash,1000);ok(p.stop<p.price&&p.take>p.price);eq(p.due,null);near(p.cost,100);eq(a.log[0].kind,'buy');ok(P.equity(a,'manual',b,t)<1000);eq(P.equity(a,'manual',b,t+13000),null);
bad(()=>P.open(a,'manual',b,50,t),/закройте/);bad(()=>P.close(a,'manual',{...b,symbol:'ETHUSDT'},t),/той же/);bad(()=>P.close(a,'manual',b,t+13000),/свежий/);
const sell=P.walkSell(b,p.qty,.1);ok(sell.price<99.9);ok(sell.slip>0);const pnl=P.close(a,'manual',b,t+1);near(pnl,sell.total-100);near(a.wallets.manual.cash,1000+pnl);near(a.wallets.manual.realized,pnl);near(a.wallets.manual.fees,p.fee+sell.fee);eq(a.wallets.manual.closed,1);eq(a.wallets.manual.wins,0);eq(a.wallets.manual.position,null);eq(P.validState(a),a);bad(()=>P.close(a,'manual',b,t),/Нет открытой/);
bad(()=>P.open(a,'manual',b,100000,t),/Недостаточно/);bad(()=>P.walkBuy(b,1000,.1),/ликвидность/);bad(()=>P.walkSell(b,10,.1),/ликвидность/);
const z=P.create(cfg,t);P.open(z,'manual',b,100,t);const prev=JSON.stringify(z);bad(()=>P.close(z,'manual',{...b,bids:[[99.9,.00001]]},t),/ликвидность/);eq(JSON.stringify(z),prev);
P.addEvent(z,'Test headline','https://example.org/article','uncertain',t);bad(()=>P.addEvent(z,'Same','https://example.org/article','negative',t),/уже записано/);bad(()=>P.addEvent(z,'bad','javascript:alert(1)','neutral',t),/Проверьте/);bad(()=>P.addEvent(z,'bad','https://user:pass@example.org','neutral',t),/Проверьте/);
const s=P.create(cfg,t);P.start(s,src,sym,t,t);eq(s.run.lastAnchor,t);eq(P.start(s,src,sym,t,t),false);bad(()=>P.start(s,'eu',sym,t,t),/другой пары/);
const ag={key:'leanUp',conflict:false,available:5};const pred=(anchor,p=[.6,.25,.15],usable=true)=>({anchor,results:[{horizon:15,p,usable}]});
function tick(s,at,fc,agreement=ag,bk=book(at)){return P.tick(s,{source:src,symbol:sym,forecast:fc,agreement,book:bk},at);}
tick(s,t+1000,pred(t));eq(s.wallets.model.position,null);eq(s.run.observed,0);
const n=t+300000;tick(s,n+1,pred(n),{key:'conflict',conflict:true,available:5});ok(s.wallets.model.position);eq(s.wallets.mtf.position,null);eq(s.run.observed,1);eq(s.log.length,1);
tick(s,n+2,pred(n));eq(s.log.length,1);eq(s.run.observed,1);
const buy=s.wallets.model.position;eq(buy.due,n+900000);const stopBook=book(n+1000,buy.stop-1,buy.stop-.9);tick(s,n+1000,pred(n),ag,stopBook);eq(s.wallets.model.position,null);eq(s.log.at(-1).reason,'stop');ok(s.wallets.model.realized<0);
const n2=n+300000;tick(s,n2+1,pred(n2));ok(s.wallets.model.position&&s.wallets.mtf.position);near(s.wallets.model.position.price,s.wallets.mtf.position.price);eq(s.run.observed,2);P.stop(s);ok(!s.run.enabled);
const due=n2+900000;tick(s,due+60000,null,ag,book(due+60000,100,100.1));eq(s.wallets.model.position,null);eq(s.wallets.mtf.position,null);eq(s.log.at(-1).reason,'horizon');eq(s.log.at(-1).at,due+60000);eq(P.validState(s),s);
const y=P.create(cfg,t);P.start(y,src,sym,t,t);tick(y,n+1,pred(n,[.6,.25,.15],false));eq(y.run.observed,1);eq(y.wallets.model.position,null);tick(y,n2+1,pred(n2,[.2,.3,.5]));eq(y.wallets.model.position,null);tick(y,n2+300000+1,pred(n2+300000),ag,book(n2));eq(y.run.observed,2);
const e=P.create(cfg,t);P.addEvent(e,'headline','https://example.org/news','positive',t);const ep=P.open(e,'manual',book(t+1),100,t+1);eq(ep.events.length,1);const target=book(t+1000,ep.take+1,ep.take+1.1);tick(e,t+1000,null,ag,target);eq(e.log.at(-1).reason,'take');ok(e.wallets.manual.realized>0);eq(e.wallets.manual.wins,1);ok(e.wallets.manual.peak>1000);
bad(()=>P.validState({...e,wallets:{...e.wallets,manual:{...e.wallets.manual,cash:999999}}}),/сверка/);
console.log('PASS '+count+' paper-account, depth, fee, freshness, A/B causality, pause, exits, event and accounting assertions');
