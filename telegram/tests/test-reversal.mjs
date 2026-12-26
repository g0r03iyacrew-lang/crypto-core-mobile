import assert from 'node:assert/strict';
import {beginSeries,updateSeries,seriesView,pauseSeries} from '../tgcloud/lib/reversal.js';
import {controlSeries,labKey,observeAsymmetric,labView} from '../tgcloud/lib/asymmetric_runner.js';
import {readLab} from '../tgcloud/lib/asymmetric_paper.js';
import {history} from '../tgcloud/lib/journal.js';

const start=Date.UTC(2026,11,26,1),symbol='BTCUSDT',source='global';
const config={side:'long',symbol,leverage:10};
const book=(px,i,qty=250)=>({ts:start+i,received:start+i,bid:px-.01,ask:px+.01,bids:[[px-.01,qty]],asks:[[px+.01,qty]],source,symbol});
const near=(x,y)=>assert.ok(Math.abs(x-y)<1e-8,x+' ≠ '+y);
for(const side of ['long','short']){
 const d=side==='long'?1:-1;
 for(const leverage of [5,10,20,50]){
   const first=beginSeries(null,{...config,side,leverage},book(100,0),start).state;
   const a=first.legs[0];
   near(a.trigger,a.entry*(1-d*.5/leverage));near(a.qty*a.entry,20*leverage);
   near(a.entryFee,20*leverage*.001);
   const good=updateSeries(first,book(100+d*.5,1),start+1);
   assert.equal(good.state.legs.length,1);assert.ok(good.state.legs[0].pnl>0);
   const almost=updateSeries(first,book(a.trigger+d*.001,2),start+2);
   assert.equal(almost.events.length,0);
   const second=updateSeries(first,book(a.trigger,3),start+3);
   near(second.events[0].triggerPnl,-10);
   assert.equal(second.state.legs.length,2);assert.notEqual(second.state.legs[1].side,side);
   assert.deepEqual(second.state.legs.map(p=>p.cost),[20,40]);
   const b=second.state.legs[1];
   near(b.trigger,b.entry*(1+d*.5/leverage));
   assert.equal(updateSeries(second.state,book(b.trigger,3),start+4).events.length,0);
   const farther=updateSeries(second.state,book(a.trigger-d*.5,4),start+4);
   const back=updateSeries(farther.state,book(b.trigger-d*.001,5),start+5);
   assert.equal(back.state.legs.length,2);
   const paused=pauseSeries(back.state,true,start+6);
   assert.equal(updateSeries(paused.state,book(b.trigger,7),start+7).state.legs.length,2);
   const next=updateSeries(pauseSeries(paused.state,false,start+7).state,book(b.trigger,8),start+8);
   assert.equal(next.events[0].reason,'marginHalf');
   near(next.events[0].triggerPnl,-20);
   assert.equal(next.state.legs[2].side,side);
   const full=updateSeries(next.state,book(b.trigger,9),start+9);
   assert.equal(full.events.length,0);assert.equal(full.state.legs.length,3);
   assert.equal(seriesView(full.state,start+9).reserved,120);
   assert.equal(seriesView(full.state,start+9).notional,120*leverage);
   assert.equal(seriesView(full.state,start+130000).pnl,null);
   assert.throws(()=>updateSeries(full.state,book(110,10,.001),start+10,true));
   const done=updateSeries(full.state,book(110,10),start+10,true);
   const expected=full.state.legs.reduce((v,p)=>{
    const exit=p.side==='long'?109.99*.9995:110.01*1.0005;
    return v+(p.side==='long'?1:-1)*(exit-p.entry)*p.qty-(p.cost*leverage+exit*p.qty)*.001;
   },0);
   near(done.state.net,expected);assert.equal(done.events.length,3);
   near(done.events.reduce((v,e)=>v+e.pnl,0),expected);
   assert.equal(done.state.legs.length,0);assert.equal(done.state.closed,1);
   if(1000+expected<120)assert.throws(()=>beginSeries(done.state,config,book(90,11),start+11));
   else assert.equal(beginSeries(done.state,config,book(90,11),start+11).state.number,2);
 }
}
const go=(state,px,i)=>updateSeries(state,book(px,i),start+i).state;
const l1=beginSeries(null,config,book(100,0),start).state;
assert.equal(go(l1,110,1).legs.length,1); // gross price gain alone is not enough
assert.equal(go(l1,111,1).lastWinner,1);
const l2=go(l1,94,1);
assert.equal(l2.legs.length,2);
assert.equal(go(l2,82,2).legs.length,2); // 40 covered, below total 60
const win2=go(pauseSeries(l2,true,start+1).state,78,2);
assert.equal(win2.lastWinner,2);assert.equal(win2.closed,1);
const l3=go(l2,100,2);
assert.equal(l3.legs.length,3);
assert.equal(go(l3,115,3).legs.length,3);
const won=updateSeries(l3,book(122,3),start+3);
assert.equal(won.events.length,3);assert.equal(won.state.lastWinner,3);
assert.ok(won.events.every(e=>e.target===120&&e.reason==='seriesTarget'&&e.winner===3));
near(won.events.reduce((v,e)=>v+e.pnl,0),won.state.net);
assert.ok(won.state.net<120&&won.events[2].pnl>=120);
assert.throws(()=>beginSeries({...won.state,net:-900},config,book(100,4),start+4));
for(const bad of [{side:'flat'},{symbol:'X'},{leverage:0},{leverage:100}]){
 assert.throws(()=>beginSeries(null,{...config,...bad},book(100,0),start));
}
const id=11,key=labKey(id,source);
let at=start,px=100,offline=false,calls=0;
const mem=new Map();
const store={
 get:async k=>structuredClone(mem.get(k)??null),
 compareAndSwap:async(k,old,v)=>{
  if(JSON.stringify(old)!==JSON.stringify(mem.get(k)??null))return {ok:false};
  mem.set(k,structuredClone(v));return {ok:true};
 }
};
const fetcher=async(url,options)=>{
 assert.equal(options.method,'GET');assert.ok(url.includes('/market/orderbook?'));calls++;
 if(offline)throw Error('offline');
 const b=book(px,at-start);
 return {ok:true,json:async()=>({retCode:0,result:{s:symbol,b:b.bids,a:b.asks,ts:b.ts}})};
};
const env={store,now:()=>at,fetcher};
const cmd=(action,version)=>controlSeries(id,source,{...config,action,version},env);
const tick=()=>observeAsymmetric(id,source,env);
const read=()=>readLab(mem.get(key));
const historyRows=async()=>history(store,key,read(),{strategy:'series'});
await tick();assert.equal(calls,0);
const before=read();
const opens=await Promise.allSettled([cmd('seriesOpen',0),cmd('seriesOpen',0)]);
assert.equal(opens.filter(x=>x.status==='fulfilled').length,1);
await assert.rejects(cmd('seriesOpen',0));
assert.equal(read().enabled,false);
at+=60000;px=94;offline=true;await tick();assert.equal(read().series.legs.length,1);
assert.equal(labView(id,source,read(),at).series.pnl,null);
offline=false;at+=60000;
await Promise.all([tick(),tick()]);assert.equal(read().series.legs.length,2);
at+=60000;px=101;await tick();assert.equal(read().series.legs.length,3);
assert.deepEqual(read().accounts,before.accounts);
await assert.rejects(cmd('seriesClose',1));
offline=true;await assert.rejects(cmd('seriesClose',3));
assert.equal(read().series.legs.length,3);offline=false;
at+=60000;await cmd('seriesClose',3);
await assert.rejects(cmd('seriesClose',3));
const rows=(await historyRows()).rows;
assert.deepEqual(rows.filter(e=>e.kind==='entry').map(e=>e.leg),[3,2,1]);
assert.deepEqual(rows.filter(e=>e.kind==='exit').map(e=>e.leg),[3,2,1]);
near(rows.filter(e=>e.kind==='exit').reduce((v,e)=>v+e.pnl,0),read().series.net);
// A winning leg can cover all posted margin while the series as a whole loses.
// Exercise the scheduler, not just the pure math, including duplicate ticks.
at+=60000;px=100;await cmd('seriesOpen',read().series.version);
at+=60000;px=94;await tick();
at+=60000;px=100;await tick();
at+=60000;px=65;await Promise.all([tick(),tick()]);
const ended=read().series;
assert.equal(ended.legs.length,0);assert.equal(ended.closed,2);
assert.equal(ended.lastWinner,2);assert.ok(ended.lastNet<0);
const auto=(await historyRows()).rows.filter(e=>e.series===2&&e.kind==='exit');
assert.equal(auto.length,3);assert.equal(auto.filter(e=>e.lastLeg).length,1);
assert.ok(auto.every(e=>e.target===120&&e.winner===2&&e.reason==='seriesTarget'));
assert.ok(auto.find(e=>e.leg===2).pnl>=120);
near(auto.reduce((n,e)=>n+e.pnl,0),ended.lastNet);
near(ended.net,ended.lastNet+rows.find(e=>e.lastLeg).seriesNet);
const idle=calls;at+=60000;await tick();assert.equal(calls,idle);
assert.equal((await history(store,key,read(),{strategy:'random'})).rows.length,0);
assert.deepEqual(read().accounts,before.accounts);
console.log('PASS PAPER reversal, both directions, 4 leverage levels, margin triggers, precise fills, stale data, competing writes, journal and independent balances.');
