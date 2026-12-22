import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {Strategy40 as S} from '../tgcloud/lib/strategy.js';
import {Portfolio40 as A} from '../tgcloud/lib/portfolio.js';
import {Research41 as R} from '../tgcloud/lib/research.js';
import {Paper38 as P} from '../tgcloud/lib/paper.js';
import {fresh,migrate,control,active,applyObservation,overview,validate} from '../tgcloud/lib/state.js';
import {collect} from '../tgcloud/lib/history.js';
import {market,validMarket,verifyRows} from '../tgcloud/lib/public-market.js';
let n=0;const eq=(a,b)=>{assert.deepEqual(a,b);n++;},ok=a=>{assert.ok(a);n++;},bad=(fn,re)=>{assert.throws(fn,re);n++;},reject=async(fn,re)=>{await assert.rejects(fn,re);n++;};
const m={source:'global',symbol:'ETHUSDT'},anchor=Math.floor(1797004800000/14400000)*14400000,now=anchor+10000;
const p=S.byId('scalp');
// Only the test suite uses constructed price data. Not shipped in dist or server modules.
function rowsFor(p,start,end,pattern='flat'){let v=100;return Array.from({length:(end-start)/p.step},(_,i)=>{const o=v,change=pattern==='bounce'?(i===(end-start)/p.step-2?.001:i===(end-start)/p.step-1?.002:-.00015):0;v*=1+change;return[start+i*p.step,o,Math.max(o,v)*1.00002,Math.min(o,v)*.99998,v,1];});}
const rows=rowsFor(p,anchor-p.count*p.step,anchor,'bounce'),history={anchor,rows};
function book(at,ref){return{...m,received:at,ts:at,latency:100,bid:ref*.9999,ask:ref,bids:[[ref*.9999,100],[ref*.999,100]],asks:[[ref,100],[ref*1.001,100]]};}
let s=fresh(m,now-1000000);eq(active(s),false);eq(overview(s).strict.cash,1000);eq(overview(s).research.cash,1000);eq(s.portfolio.market,m);eq(s.portfolio.training.market,m);bad(()=>fresh({source:'fake',symbol:'ETHUSDT'}),/рынок/);bad(()=>fresh({source:'global',symbol:'BADUSDT'}),/рынок/);
control(s,'startResearch',now-500000);ok(active(s));eq(s.portfolio.enabled,false);eq(s.portfolio.training.enabled,true);bad(()=>migrate(s.portfolio),/остановите/);bad(()=>control(s,'delete'),/Неизвестная/);
const before=JSON.stringify(s.portfolio.lanes);applyObservation(s,p,history,now,book(now,rows.at(-1)[4]),now);eq(A.totals(s.portfolio.training,null,now).open,1);eq(JSON.stringify(s.portfolio.lanes),before);eq(s.portfolio.training.lanes.scalp.paper.wallets.manual.position.cost,20);ok(s.portfolio.training.lanes.scalp.report);ok(!s.portfolio.lanes.scalp.report);const pos=s.portfolio.training.lanes.scalp.paper.wallets.manual.position;
control(s,'pause',now);ok(active(s));bad(()=>migrate(s.portfolio),/закройте/);applyObservation(s,p,null,now+60000,book(now+60000,pos.take*1.001),now+60000);eq(active(s),false);ok(s.portfolio.training.lanes.scalp.paper.wallets.manual.realized>0);const copy=migrate(s.portfolio,now+60001);eq(copy.portfolio.training.lanes.scalp.paper.wallets.manual,s.portfolio.training.lanes.scalp.paper.wallets.manual);eq(copy.portfolio.training.lanes.scalp.report,null);eq(copy.portfolio.training.enabled,false);eq(copy.portfolio.market,m);eq(overview(copy).research.closed,1);eq(overview(copy).strict.closed,0);eq(validate(copy),copy);
// Stale book or wrong anchor must never create a new entry. Strict portfolio gate is unchanged.
let other=fresh(m,now-1000000);control(other,'startResearch',now-500000);applyObservation(other,p,history,now,book(now-20000,rows.at(-1)[4]),now);eq(A.totals(other.portfolio.training,null,now).open,0);let q=fresh(m,now-1000000);control(q,'startStrict',now-500000);const flat={anchor,rows:rowsFor(p,anchor-p.count*p.step,anchor)};applyObservation(q,p,flat,now,book(now,100),now);eq(q.portfolio.lanes.scalp.report.allowed,false);eq(A.totals(q.portfolio,null,now).open,0);
// Chunked historical loading: bounded network requests, no gaps, restart-safe cache, no future bar.
const data=new Map(),cache={getMany:async keys=>{ok(keys.length<=75);return keys.map(k=>data.get(k)??null);},set:async(k,v,o)=>{ok(o.ttl<=3*86400);data.set(k,v);}};let count=0;const fake={candles:async(p,a,b)=>{ok(b<=anchor);ok((b-a)/p.step<=300);count++;return rowsFor(p,a,b);}};
let report=await collect(fake,cache,m,p,anchor,4);ok(!report.history);eq(report.requests,4);eq(count,4);for(let i=0;i<60&&!report.history;i++){const c=count;report=await collect(fake,cache,m,p,anchor,4);ok(count-c<=4);}ok(report.history);eq(report.ready,43200);eq(report.history.rows[0][0],anchor-p.count*p.step);eq(report.history.rows.at(-1)[0],anchor-p.step);eq(S.validate(report.history.rows,p).length,p.count);const k=data.keys().next().value;data.set(k,[[0]]);report=await collect(fake,cache,m,p,anchor,4);ok(report.history);ok(report.requests<=4);
await reject(()=>collect({candles:async()=>{throw Error('rate limit');}},{getMany:async a=>a.map(()=>null),set:async()=>{}},m,p,anchor),/rate limit/);
// Actual market adapter builds only documented public endpoints. Provider errors fail closed.
const calls=[];const mock=async(u,o)=>{calls.push([u,o.method]);return {ok:true,json:async()=>u.includes('/time')?{retCode:0,result:{timeSecond:String(now/1000)}}:{retCode:0,result:{s:'ETHUSDT',b:[['99.99','100']],a:[['100','100']],ts:now}}};};const api=market(m,mock,()=>now);eq(await api.time(),now);ok(P.fresh(await api.depth(),m.source,m.symbol,now));ok(calls.every(([u,method])=>u.startsWith('https://api.bybit.com/v5/market/')&&method==='GET'));await reject(()=>market(m,async()=>({ok:false,status:429}),()=>now).time(),/429/);bad(()=>verifyRows([[0,1,1,1,1,1]],p,anchor-p.step,anchor),/история/);
const html=await readFile(new URL('../dist/index.html',import.meta.url),'utf8');ok(html.includes('4.2 RC'));ok(html.includes('Серверное обучение'));ok(html.includes('https://telegram.org/js/telegram-web-app.js'));ok(html.includes('connect-src \'self\''));ok(html.includes('migration-v42.js'));ok(!html.includes('owner_generated.js'));ok(!html.includes('owner.generated.js'));
console.log('PASS '+n+' checks: profile preservation, strict gate, simulated entries/exits, chunk warm-up, transport, UI assets.');
