import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {Strategy40 as S} from '../tgcloud/lib/strategy.js';
import {HORIZONS,WARM,features,samples,trainProfile,trainHorizon,fit,predict,score,blankForecast,advance,overviewForecast,drift,forecastKey,canIssue,classify} from '../tgcloud/lib/forecast_core.js';
let n=0;const eq=(a,b)=>{assert.deepEqual(a,b);n++;},ok=a=>{assert.ok(a);n++;},near=(a,b)=>ok(Math.abs(a-b)<1e-10);
const anchor=Date.UTC(2026,11,23,12),market={source:'global',symbol:'BTCUSDT'};
function rows(p){const a=Math.floor(anchor/p.step)*p.step;return Array.from({length:p.count},(_,i)=>{const c=110+Math.sin(i/17)*1.6+Math.sin(i/97)*3+i*.0002;return[a-(p.count-i)*p.step,c,c+.2,c-.2,c,10+Math.abs(Math.sin(i/11))*50];});}
const reports={};
for(const p of S.PROFILES){
 const a=rows(p),base=trainProfile(a,p);reports[p.id]=base;eq(base.count,p.count);eq(Object.keys(base.models).length,HORIZONS[p.id].length);ok(JSON.stringify(base).length<45000);
 const b=a.map((r,i)=>i<Math.floor(p.count*.75)?r:[r[0],...r.slice(1,5).map(x=>x*(1+.1*Math.sin(i))),r[5]]);
 const perturbed=trainProfile(b,p);
 for(const h of HORIZONS[p.id]){
  const m=base.models[h.id],q=perturbed.models[h.id];
  ok(!!m.model);eq(m.model,q.model);eq(m.which,q.which);eq(m.baseKind,q.baseKind);eq(m.tune,q.tune);ok(m.trainLastLabel<m.cutoff);
  eq(m.candidates.length,6);eq(m.candidates,q.candidates);eq(m.candidates[0].id,m.which.id);
  const x=samples(a,h,WARM,Math.floor(a.length*.75));ok(x.every((v,i)=>!i||v.i-x[i-1].i>=h.bars));ok(x.at(-1).i+h.bars<Math.floor(a.length*.75));
  const f=features(a,Math.floor(a.length*.75)-1,h);eq(f,features(b,Math.floor(a.length*.75)-1,h));eq(f,features(a.slice(0,Math.floor(a.length*.75)),Math.floor(a.length*.75)-1,h));
  const prob=predict(m.model,m.which,features(a,a.length-1,h).keys,m.baseKind);near(prob.p.reduce((s,v)=>s+v,0),1);ok(prob.p.every(v=>v>=0&&v<=1));ok(prob.support>=0);ok(m.hold.n>0);ok(m.hold.brier>=0&&m.hold.brier<=2);
 }
}
eq(Object.values(HORIZONS).flat().length,8);
near(score([1,0,0],0),0);near(score([1,0,0],2),2);eq(classify(.2,.15),0);eq(classify(-.2,.15),2);eq(classify(.1,.15),1);
const p=S.byId('scalp'),all=rows(p),live=all.slice(-600),a=all.at(-1)[0]+p.step,now=a+10000,h=HORIZONS.scalp[0],fresh=blankForecast(p);
fresh.report=reports.scalp;
const started=advance(fresh,p,live,now,'event');ok(!!started.ledgers.m5.pending);ok(!!started.ledgers.m15.pending);eq(fresh.ledgers.m5.pending,null);eq(started.ledgers.m5.pending.issuedAt,now);eq(started.ledgers.m5.pending.target,a+h.bars*p.step);
const f=started.ledgers.m5.pending;eq(advance(started,p,live,now+1000,'event'),started);eq(advance(started,p,live,now+60000,'event'),started);
const future=Array.from({length:5},(_,i)=>{const v=f.reference*(1+i*.001);return[a+i*p.step,v,v+.1,v-.1,v,8];});
const next=advance(started,p,live.concat(future),f.target+10000,'quiet');eq(next.ledgers.m5.n,1);eq(next.ledgers.m5.recent[0].at,f.target);eq(next.ledgers.m5.recent[0].y,0);eq(next.ledgers.m5.groups['news:event'].n,1);eq(next.ledgers.m5.lastTarget,f.target);eq(next.ledgers.m5.pending.anchor,f.target);eq(next.ledgers.m15.pending.issuedAt,now);
near(next.ledgers.m5.loss,score(f.p,0));near(next.ledgers.m5.baseLoss,score(f.base,0));
const later=Array.from({length:600},(_,i)=>{let v=100;return[f.target+i*p.step,v,v+.1,v-.1,v,10];});const missed=advance(started,p,later,later.at(-1)[0]+p.step+10000,'unknown');eq(missed.ledgers.m5.missing,1);eq(missed.ledgers.m5.n,0);
const before=advance(fresh,p,live,a+2000);eq(before,fresh);eq(advance(fresh,p,live,a+59999),fresh);eq(canIssue(p,a,now),true);
const changed=structuredClone(started),l=changed.ledgers.m5,key=l.pending.variant;l.variants[key]={n:30,loss:12,baseLoss:18,recent:Array(20).fill(.2)};eq(drift(l,key).confirmed,true);eq(drift(l,'different').confirmed,false);l.variants[key].recent=Array(20).fill(-.1);eq(drift(l,key).blocked,true);
const publicView=overviewForecast(started,p,now);eq(publicView.length,2);ok(!('model' in publicView[0].training));eq(publicView[0].forecast.reference,f.reference);if(!f.passed)eq(publicView[0].forecast.p,null);const expired=overviewForecast(started,p,f.target);eq(expired[0].forecast,null);eq(expired[0].awaitingSettlement,true);
ok(forecastKey(1,market,p)!==forecastKey(2,market,p));ok(forecastKey(1,market,p)!==forecastKey(1,{...market,symbol:'ETHUSDT'},p));
const ui=await readFile(new URL('../dist/forecast-ui.js',import.meta.url),'utf8'),html=await readFile(new URL('../dist/index.html',import.meta.url),'utf8'),runner=await readFile(new URL('../tgcloud/tasks/paperTick.js',import.meta.url),'utf8');
ok(html.includes('5.3.3')&&html.includes('serverForecastAudit')&&html.includes('forecast-ui.js'));ok(ui.includes("'cryptoForecast'")&&ui.includes('Исследовательская оценка'));ok(!ui.includes('innerHTML'));ok(runner.includes("tasks.enqueue('forecastTick'"));
console.log('PASS '+n+' checks: 8 horizons, non-overlap, holdout isolation, causal issuance, exact forward settlement, missed data, model-specific drift, probabilities and UI.');
