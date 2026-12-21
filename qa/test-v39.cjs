'use strict';
const assert=require('node:assert/strict');require('../paper-v38.js');require('../strategy-v39.js');require('../autopilot-v39.js');
const S=Strategy39,A=Auto39,P=Paper38;let count=0;
function eq(x,y){assert.deepEqual(x,y);count++}function ok(x){assert.ok(x);count++}function near(x,y,t=1e-8){assert.ok(Math.abs(x-y)<t,x+' != '+y);count++}function bad(f,re){assert.throws(f,re);count++}
const cfg=S.defaults,step=S.STEP,t=1800000000000;
for(const c of [{...cfg,size:101},{...cfg,feePct:-1},{...cfg,capital:1},{...cfg,slipPct:0},{...cfg,stopPct:0},{...cfg,takePct:11}])bad(()=>S.config(c),/параметры/);
const row=(i,o,h,l,c,v=1)=>[t+i*step,o,h,l,c,v];
const candles=[row(0,100,103,98,101),row(1,101,103,100,102),row(2,102,104,101,103)];
const rule={bars:2},both=S.fillTrade(candles,0,rule,cfg);
eq(both.exit,0);eq(both.why,'stop');ok(both.net<0);near(both.entryPrice,100.08);near(both.exitPrice,100.08*.99*.9992);
const gap=S.fillTrade([row(0,100,100.1,99.9,100),row(1,97,99,96,98)],0,rule,cfg);
eq(gap.why,'stop-gap');near(gap.exitPrice,97*.9992);
const take=S.fillTrade([row(0,100,104,99.7,103),row(1,103,104,102,103)],0,rule,cfg);
eq(take.why,'take');ok(take.net>0);
const flat=[row(0,100,100,100,100),row(1,100,100,100,100)];const trade=S.fillTrade(flat,0,rule,cfg);eq(trade.why,'horizon');ok(trade.net<0);ok(S.fillTrade(flat,0,rule,cfg,2).net<trade.net);
const base={cash:1000,peak:1000,cap:1000,dayPnl:0,entries:0,lastLoss:0};eq(S.risk(base,t),'');ok(S.risk({...base,cash:970},t));ok(S.risk({...base,peak:1100,cash:1067},t));ok(S.risk({...base,dayPnl:-10},t));ok(S.risk({...base,entries:8},t));ok(S.risk({...base,lastLoss:t-899999},t));eq(S.risk({...base,lastLoss:t-900000},t),'');
// Test-only deterministic candles, not published as market data.
function fixture(n){const out=[];let price=100;for(let i=0;i<n;i++){const o=price,drift=i%36<28?.001:-.0015;price*=1+drift;const v=i%36===0?10:1;out.push(row(i,o,Math.max(o,price)*1.0003,Math.min(o,price)*.9997,price,v));}return out;}
const rows=fixture(S.N);const ind=S.indicators(rows),prefix=S.indicators(rows.slice(0,600));eq(prefix,ind.slice(0,600));
bad(()=>S.indicators(rows.slice(0,30)),/Недостаточно/);const broken=rows.slice(0,500);broken[400]=[...broken[400]];broken[400][0]+=step;bad(()=>S.indicators(broken),/история/);
const report=S.evaluate(rows);eq(report.count,12960);eq(report.candidates.length,4);eq(report.anchor,rows.at(-1)[0]+step);eq(report.chosen,S.select(report.candidates));eq(report.allowed,S.gate(report.candidates.find(x=>x.id===report.chosen)).length===0);
for(const c of report.candidates){if(c.train.first!==null)ok(c.train.first>=rows[300][0]);if(c.train.last!==null)ok(c.train.last<=rows[6480][0]);if(c.tune.first!==null)ok(c.tune.first>=rows[6480][0]);if(c.tune.last!==null)ok(c.tune.last<=rows[9720][0]);if(c.control.first!==null)ok(c.control.first>=rows[9720][0]);if(c.control.last!==null)ok(c.control.last<=report.anchor);}
const changed=rows.map((r,i)=>i<9720?r:[r[0],...r.slice(1,5).map(x=>x*1.1),r[5]]);const report2=S.evaluate(changed);eq(report2.chosen,report.chosen);for(let i=0;i<4;i++){eq(report2.candidates[i].train,report.candidates[i].train);eq(report2.candidates[i].tune,report.candidates[i].tune);}
const good={n:30,wins:20,netPct:.5,meanPct:.1,pf:2,ddPct:.5},badStats={...good,netPct:-.5};const c1={id:'a',train:good,tune:good,control:badStats,half1:good,half2:good,stress:good};const c2={...c1,id:'b',tune:{...good,netPct:.4},control:good};eq(S.select([c1,c2]),'a');ok(S.gate(c1).length>0);eq(S.gate(c2),[]);ok(S.gate({...c2,stress:badStats}).length>0);ok(S.gate({...c2,half1:badStats}).length>0);eq(S.select([{...c1,train:badStats}]),null);
const Astate=A.create(cfg,t);eq(A.valid(Astate),Astate);eq(Astate.paper.wallets.manual.cash,1000);eq(Astate.enabled,false);
const anchor=rows.at(-1)[0]+step,ctx={source:'binance',symbol:'BTCUSDT',anchor,rows,historyFresh:true};
ok(A.ready(ctx,anchor));ok(!A.ready(ctx,anchor+step));ok(!A.ready({...ctx,historyFresh:false},anchor));A.start(Astate,ctx,anchor);eq(Astate.lastAnchor,anchor);eq(Astate.enabled,true);bad(()=>A.start(Astate,{...ctx,symbol:'ETHUSDT'},anchor),/другим/);
function book(at,ref){return{source:'binance',symbol:'BTCUSDT',received:at,ts:at,latency:100,bid:ref*.9999,ask:ref,bids:[[ref*.9999,100],[ref*.999,100]],asks:[[ref,100],[ref*1.001,100]]};}
ok(A.tick(Astate,{...ctx,book:book(anchor,rows.at(-1)[4])},anchor));eq(Astate.paper.wallets.manual.position,null);eq(Astate.report.anchor,anchor);eq(Astate.observed,0);A.stop(Astate);eq(Astate.enabled,false);
// Force a control-approved report only in this test to exercise the forward execution path.
let latest=rows.slice();const last=latest.at(-1),next=row(S.N,last[4],last[4]*1.031,last[4]*.999,last[4]*1.03,100);latest=[...latest.slice(1),next];const at=anchor+step,ctx2={...ctx,anchor:at,rows:latest,book:book(at,next[4])};
const sig=S.signal(latest,'breakout');ok(sig.active);eq(sig.anchor,at);
const pilot=A.create(cfg,anchor);A.start(pilot,ctx,anchor);pilot.report={...report,anchor,source:'binance',symbol:'BTCUSDT',chosen:'breakout',allowed:true,reasons:[]};
if(S.day(anchor)!==S.day(at))pilot.report.anchor=at; // fixture only
ok(A.tick(pilot,ctx2,at));ok(pilot.paper.wallets.manual.position);eq(pilot.paper.wallets.manual.position.rule,'breakout');eq(pilot.observed,1);near(pilot.paper.wallets.manual.cash,900);eq(pilot.paper.log.length,1);
A.tick(pilot,ctx2,at+1);eq(pilot.paper.log.length,1);eq(pilot.observed,1);
const exit=pilot.paper.wallets.manual.position.due;A.stop(pilot);A.tick(pilot,{...ctx2,book:book(exit+1000,next[4]),historyFresh:false},exit+1000);eq(pilot.paper.wallets.manual.position,null);eq(pilot.paper.log.at(-1).reason,'horizon');eq(pilot.paper.log.at(-1).at,exit+1000);ok(pilot.paper.wallets.manual.realized<0);eq(A.valid(pilot),pilot);
const no=A.create(cfg,anchor);A.start(no,ctx,anchor);no.report={...pilot.report,allowed:false,reasons:['нет преимущества']};A.tick(no,ctx2,at);eq(no.paper.wallets.manual.position,null);ok(no.decision.includes('запрещён'));
const drift=A.create(cfg,anchor);A.start(drift,ctx,anchor);drift.report={...pilot.report,allowed:true};A.tick(drift,{...ctx2,book:book(at,next[4]*1.003)},at);eq(drift.paper.wallets.manual.position,null);ok(drift.decision.includes('0,15%'));
const stale=A.create(cfg,anchor);A.start(stale,ctx,anchor);stale.report={...pilot.report,allowed:true};A.tick(stale,{...ctx2,book:book(at-20000,next[4])},at);eq(stale.paper.wallets.manual.position,null);eq(stale.observed,0);
const wrong=A.create(cfg,anchor);A.start(wrong,ctx,anchor);eq(A.tick(wrong,{...ctx2,symbol:'ETHUSDT'},at),false);
console.log('PASS '+count+' strategy screening, causal candles, realistic costs, control gating, risk and forward paper execution assertions');
