import assert from 'node:assert/strict';
import {beginSeries,updateSeries,seriesView,pauseSeries} from '../tgcloud/lib/reversal.js';
import {controlSeries,labKey,observeAsymmetric,labView} from '../tgcloud/lib/asymmetric_runner.js';
import {readLab} from '../tgcloud/lib/asymmetric_paper.js';
import {history} from '../tgcloud/lib/journal.js';

const start=Date.UTC(2026,11,26,1),symbol='BTCUSDT',source='global';
const config={side:'long',symbol,step:50,third:'between'};
const book=(px,i,qty=20)=>({ts:start+i,received:start+i,bid:px-.01,ask:px+.01,bids:[[px-.01,qty]],asks:[[px+.01,qty]],source,symbol});
const near=(x,y)=>assert.ok(Math.abs(x-y)<1e-8,x+' ≠ '+y);
for(const side of ['long','short']){
 const d=side==='long'?1:-1;
 for(const third of ['between','return','step']){
  const first=beginSeries(null,{...config,side,third},book(100,0),start).state;
  assert.equal(first.legs.length,1);near(first.trigger,first.legs[0].entry*(1-d*.5));
  const good=updateSeries(first,book(100+d*10,1),start+1);
  assert.equal(good.state.legs.length,1);assert.ok(good.state.legs[0].pnl>0);
  const almost=updateSeries(first,book(first.trigger+d*.01,2),start+2);
  assert.equal(almost.events.length,0);
  const second=updateSeries(first,book(first.trigger,3),start+3);
  assert.equal(second.state.legs.length,2);assert.notEqual(second.state.legs[1].side,side);
  assert.deepEqual(second.state.legs.map(p=>p.cost),[20,40]);
  assert.equal(updateSeries(second.state,book(100,3),start+4).events.length,0);
  const farther=updateSeries(second.state,book(first.trigger-d*5,4),start+4);
  const back=updateSeries(farther.state,book(first.trigger-d*2,5),start+5);
  assert.equal(back.state.legs.length,2);
  const px=third==='between'?first.trigger+d*5:third==='return'?first.legs[0].entry:second.state.legs[1].entry*(1+d*.51);
  const paused=pauseSeries(back.state,true,start+6);
  assert.equal(updateSeries(paused.state,book(px,7),start+7).state.legs.length,2);
  const next=updateSeries(pauseSeries(paused.state,false,start+7).state,book(px,8),start+8);
  assert.equal(next.events[0].reason,third);assert.equal(next.state.legs[2].side,side);
  if(third==='between')assert.ok(next.state.legs.every(p=>p.pnl<0));
  const full=updateSeries(next.state,book(px,9),start+9);
  assert.equal(full.events.length,0);assert.equal(full.state.legs.length,3);
  assert.equal(seriesView(full.state,start+9).reserved,120);
  assert.equal(seriesView(full.state,start+130000).pnl,null);
  assert.throws(()=>updateSeries(full.state,book(110,10,.001),start+10,true));
  const done=updateSeries(full.state,book(110,10),start+10,true);
  const expected=full.state.legs.reduce((v,p)=>{
   const exit=p.side==='long'?109.99*.9995:110.01*1.0005;
   return v+(p.side==='long'?1:-1)*(exit-p.entry)*p.qty-(p.cost+exit*p.qty)*.001;
  },0);
  near(done.state.net,expected);assert.equal(done.events.length,3);
  near(done.events.reduce((v,e)=>v+e.pnl,0),expected);
  assert.equal(done.state.legs.length,0);assert.equal(done.state.closed,1);
  assert.equal(beginSeries(done.state,config,book(90,11),start+11).state.number,2);
 }
}
for(const bad of [{side:'flat'},{symbol:'X'},{step:0},{step:100},{third:'unknown'}]){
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
at+=60000;px=49;offline=true;await tick();assert.equal(read().series.legs.length,1);
assert.equal(labView(id,source,read(),at).series.pnl,null);
offline=false;at+=60000;
await Promise.all([tick(),tick()]);assert.equal(read().series.legs.length,2);
at+=60000;px=53;await tick();assert.equal(read().series.legs.length,3);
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
const idle=calls;at+=60000;await tick();assert.equal(calls,idle);
assert.equal((await history(store,key,read(),{strategy:'random'})).rows.length,0);
assert.deepEqual(read().accounts,before.accounts);
console.log('PASS PAPER reversal, both directions, 3 trigger modes, precise fills, stale data, competing writes, journal and independent balances.');
