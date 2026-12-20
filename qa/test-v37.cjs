'use strict';
const assert=require('node:assert/strict');
require('../engine-v36.js');require('../mtf-v37.js');require('../engine-v37.js');
const E=Engine37,T=MTF37,S=E.STEP;
let count=0;const eq=(a,b)=>{assert.deepEqual(a,b);count++},ok=(a,m)=>{assert.ok(a,m);count++},close=(a,b,t=1e-10)=>ok(Math.abs(a-b)<t,a+' != '+b);
const base=Date.UTC(2026,0,1);
const mk=(i,p)=>[base+i*S,p,p+1,p-1,p+.1,i+1];
const r=[mk(0,100),mk(1,101),mk(2,102),mk(3,103),mk(4,104),mk(5,105),mk(6,106)];
eq(T.aggregate(r,3),[[base,100,103,99,102.1,6],[base+3*S,103,106,102,105.1,15]]);
eq(T.aggregate(r.slice(1),3),[[base+3*S,103,106,102,105.1,15]]);
eq(T.aggregate(r.filter((_,i)=>i!==1),3),[[base+3*S,103,106,102,105.1,15]]);
eq(T.aggregate(r.slice(0,2),3),[]);eq(T.aggregate(r,1),r);
assert.throws(()=>T.aggregate(r,2));count++;
const rising=Array.from({length:50},(_,i)=>mk(i,100+i)),falling=Array.from({length:50},(_,i)=>mk(i,200-i));
const flat=Array.from({length:50},(_,i)=>[base+i*S,100,100,100,100,1]);
let up=T.indicators(rising,1),down=T.indicators(falling,1),neutral=T.indicators(flat,1);
eq(up[26].ready,false);eq(up[27].ready,true);eq(up.at(-1).direction,1);eq(down.at(-1).direction,-1);eq(neutral.at(-1).direction,0);
close(up.at(-1).adx,100);close(down.at(-1).adx,100);close(neutral.at(-1).adx,0);
close(up.at(-1).rsi,100);close(down.at(-1).rsi,0);close(neutral.at(-1).rsi,50);
close(up[7].ema8,103.6);close(up[20].ema21,110.1);close(up[8].ema8,104.6);
eq(neutral.at(-1).regime,'range');eq(up.at(-1).regime,'trend');
eq(T.agreement([{ready:true,direction:1},{ready:true,direction:-1}]).key,'conflict');
eq(T.agreement([{ready:true,direction:1},{ready:false}]).available,1);
eq(T.agreement([{ready:true,direction:0},{ready:true,direction:0}]).key,'mixed');
eq(T.agreement([]).key,'unknown');
const rows=Array.from({length:E.N},(_,i)=>{const a=100+Math.sin(i*.07)*2+Math.cos(i*.003)*7,open=a-.1,close=a,vol=200+20*Math.sin(i*.11);return[base+i*S,open,a+.3,a-.3,close,vol]});
const whole=T.featureMatrix(rows);eq(whole[T.WARM].length,9);ok(whole[T.WARM].every(Number.isFinite));
for(const idx of [T.WARM,T.WARM+1,3333,5000,rows.length-2]){
 const partial=T.featureMatrix(rows.slice(0,idx+1));eq(partial[idx],whole[idx]);
 const snap=T.snapshot(rows.slice(0,idx+1));ok(snap.frames.every(t=>!t.time||t.time<=rows[idx][0]+S));eq(snap.anchor,rows[idx][0]+S);
}
const changed=rows.map((x,i)=>i>4000?[x[0],x[1]*2,x[2]*2,x[3]*2,x[4]*2,x[5]*10]:x);
eq(T.featureMatrix(changed)[4000],whole[4000]);
const snap=T.snapshot(rows);eq(snap.frames.length,5);eq(snap.agreement.available,5);
for(const f of snap.frames){ok(f.ready);ok(f.adx>=0&&f.adx<=100);ok(f.rsi>=0&&f.rsi<=100);ok(f.time<=snap.anchor);eq(f.time%(f.n*S),0);}
const partialSnap=T.snapshot(rows.slice(0,360));ok(partialSnap.agreement.available<5);eq(partialSnap.frames.find(f=>f.n===288).ready,false);
const result=E.analyze(rows);
eq(result.version,'3.7');eq(result.results.length,4);eq(result.count,E.N);eq(result.anchor,rows.at(-1)[0]+S);
for(const a of result.results){
 ok(a.trainLastLabel<a.tuneFirst);ok(a.tuneLastLabel<a.testFirst);ok(a.trainCount>0&&a.tuneCount>0&&a.testCount>=60);
 eq(Object.keys(a.holdout).length,7);ok(Object.values(a.holdout).every(n=>Number.isFinite(n)&&n>=0&&n<=2));
 const c=a.comparison;eq(c.holdLegacy,a.holdout[c.legacyBest]);eq(c.holdMtf,a.holdout[c.mtfBest]);
 eq(a.family,c.tuneLegacy-c.tuneMtf>=.003?'mtf':'legacy');eq(a.model,a.family==='mtf'?c.mtfBest:c.legacyBest);
 eq(a.gate.nonDegrade,a.family==='legacy'||c.holdMtf<=c.holdLegacy);eq(a.usable,Object.values(a.gate).every(Boolean));
 if(!a.usable)eq(a.p,null);else close(a.p.reduce((s,n)=>s+n,0),1);
}
assert.throws(()=>E.analyze(rows.slice(0,-1)));count++;
console.log('PASS',count,'MTF, indicators, alignment, leakage and candidate-validation assertions. Test fixtures never served to app.');
