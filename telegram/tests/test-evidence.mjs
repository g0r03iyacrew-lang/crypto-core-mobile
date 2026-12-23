import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {Strategy40 as S} from '../tgcloud/lib/strategy.js';
import {Research41 as R} from '../tgcloud/lib/research.js';
import {historical,blankShadow,updateShadow,reportShadow,newsContext,preferred,evidenceKey} from '../tgcloud/lib/evidence_core.js';
let n=0;const eq=(a,b)=>{assert.deepEqual(a,b);n++;},ok=a=>{assert.ok(a);n++;};
const m={source:'global',symbol:'BTCUSDT'},p=S.byId('scalp'),anchor=Math.floor(Date.UTC(2026,11,23,10,0)/p.step)*p.step,now=anchor+10000;
function rows(p){return Array.from({length:p.count},(_,i)=>{const t=Math.floor(anchor/p.step)*p.step-(p.count-i)*p.step,c=100+Math.sin(i/23)*3+Math.sin(i/73)*2+i*.0004;return[t,c,c+.25,c-.25,c,2+Math.abs(Math.sin(i/11))*8];});}
// Full histories, independently perturbed held-out quarter: selection must be identical.
for(const p of S.PROFILES){
 const a=rows(p),base=historical(a,p,m),b=a.map((r,i)=>i<Math.floor(p.count*.75)?r:[r[0],...r.slice(1,5).map(x=>x*(1+.1*Math.sin(i))),r[5]]);
 const changed=historical(b,p,m);eq(base.rank,changed.rank);eq(base.chosen,changed.chosen);eq(base.count,p.count);eq(base.rank.length,6);ok(JSON.stringify(base).length<60000);ok(base.purgeBars>=Math.max(...R.rules(p).map(r=>r.bars)));
 for(const q of base.rank){eq(q.folds.length,3);for(const f of q.folds){ok(f.end<=base.controlStart);ok(f.train.last===null||f.train.last<=f.start-base.purgeBars*p.step);ok(f.val.last===null||f.val.last<=f.end);}}
}
const hrows=Array.from({length:1500},(_,i)=>{const c=100+i*.0005;return[anchor-(1500-i)*p.step,c,c+.01,c-.01,c,10];});const last=hrows.at(-1);last[4]+=.2;last[2]=last[4]+.01;last[5]=40;
const h={anchor,rows:hrows},price=last[4],book=(at,v=price)=>({...m,received:at,ts:at,latency:50,bid:v*.9999,ask:v,bids:[[v*.9999,100]],asks:[[v,100]]});
const signals=R.features(hrows,p).at(-1).signals;ok(signals.breakout&&signals.momentum);
const original=blankShadow(p),a=updateShadow(original,p,m,h,now,book(now),now,'event');ok(a.rules.breakout.pending);ok(a.rules.momentum.pending);eq(original.rules.breakout.pending,null);eq(a.observed,1);
eq(updateShadow(a,p,m,h,now,book(now),now,'event'),a);
const b=updateShadow(a,p,m,null,now+60000,book(now+60000,price*.98),now+60000);eq(b.rules.breakout.pending,null);eq(b.rules.breakout.all.n,1);ok(b.rules.breakout.all.sum<0);eq(b.rules.breakout.groups['news:event'].n,1);
const c=updateShadow(a,p,m,null,now+181000,book(now+181000,price*1.1),now+181000);eq(c.rules.breakout.all.n,0);eq(c.rules.breakout.missed,1);eq(c.rules.breakout.pending,null);
const d=updateShadow(a,p,m,null,now+60000,book(now+60000,price*1.03),now+60000);eq(d.rules.breakout.all.wins,1);ok(d.rules.breakout.all.sum>0);eq(reportShadow(d,p).rules.find(x=>x.id==='breakout').forwardOK,false);
eq(updateShadow(null,p,m,h,now,book(now-20000),now),null);eq(updateShadow(null,p,m,h,now+60000,book(now+60000),now+60000),null);
const future={sources:[1,2,3].map(()=>({available:true,lastSuccess:now-5})),events:[{relevant:true,seenAt:now+1}]};eq(newsContext(future,now),'quiet');eq(newsContext({...future,events:[{relevant:true,seenAt:now-1}]},now),'event');eq(newsContext(null,now),'unknown');eq(newsContext({...future,events:[{relevant:true,baseline:true,seenAt:now-1}]},now),'quiet');
const cap=blankShadow(p),q=cap.rules.breakout;q.all={n:30,wins:30,sum:30,gain:30,loss:0,sq:30};q.recent=Array.from({length:30},()=>({ret:1,at:now}));const live=reportShadow(cap,p),report={passed:true,chosen:'breakout',period:S.period(p,anchor)};
eq(preferred(report,live,p,now),'breakout');eq(preferred({...report,passed:false},live,p,now),null);eq(preferred({...report,period:report.period-1},live,p,now),null);eq(preferred(report,reportShadow(d,p),p,now),null);q.recent=q.recent.map(x=>({...x,ret:-1}));eq(preferred(report,reportShadow(cap,p),p,now),null);
const lane=R.create(now).lanes.scalp;eq(R.choose(lane,p,h,'momentum').rule.id,'momentum');ok(R.choose(lane,p,h,'not-a-rule').rule.id!=='not-a-rule');ok(evidenceKey('forward',1,m,p)!==evidenceKey('forward',2,m,p));
const html=await readFile(new URL('../dist/index.html',import.meta.url),'utf8'),js=await readFile(new URL('../dist/cloud-ui.js',import.meta.url),'utf8');ok(html.includes('4.4.0')&&html.includes('cloudEvidence'));ok(js.includes('Глубокое обучение'));ok(!js.includes('innerHTML'));
console.log('PASS '+n+' checks: full histories, held-out isolation, purge, shadow fills, missing snapshots, news timing, proof-based PAPER priority and UI.');
