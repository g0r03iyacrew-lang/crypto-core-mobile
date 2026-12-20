/* CRYPTO CORE 3.7: baseline features vs causal multi-timeframe features; public history only. */
'use strict';
globalThis.Engine37=(()=>{
 const E=Engine36,T=MTF37,{STEP,N,H,BAND}=E,K=45;
 const mean=a=>a.reduce((s,x)=>s+x,0)/a.length;
 const simple=(a,b)=>100*(a/b-1);
 const q=(a,p)=>{const s=a.slice().sort((x,y)=>x-y),i=(s.length-1)*p,j=Math.floor(i);return s[j]+(s[Math.ceil(i)]-s[j])*(i-j)};
 const shares=a=>{const p=[1,1,1];for(const s of a)p[s.y]++;return p.map(x=>x/(a.length+3))};
 function scale(train){
   const d=train[0].x.length,m=Array(d).fill(0),v=Array(d).fill(0);
   for(const a of train)for(let j=0;j<d;j++)m[j]+=a.x[j]/train.length;
   for(const a of train)for(let j=0;j<d;j++)v[j]+=(a.x[j]-m[j])**2/train.length;
   return{m,s:v.map(x=>Math.sqrt(x)||1)};
 }
 const standard=(x,s)=>x.map((v,j)=>Math.max(-5,Math.min(5,(v-s.m[j])/s.s[j])));
 function logistic(train){
   const d=train[0].z.length+1,w=Array.from({length:3},()=>new Float64Array(d));
   const predict=z=>{let a=w.map(row=>{let s=row[d-1];for(let j=0;j<d-1;j++)s+=row[j]*z[j];return s}),m=Math.max(...a);a=a.map(v=>Math.exp(v-m));const sum=a.reduce((s,v)=>s+v,0);return a.map(v=>v/sum)};
   for(let ep=0;ep<85;ep++){
     const grad=Array.from({length:3},()=>new Float64Array(d));
     for(const a of train){const p=predict(a.z);for(let c=0;c<3;c++){const e=p[c]-(a.y===c?1:0);for(let j=0;j<d-1;j++)grad[c][j]+=e*a.z[j];grad[c][d-1]+=e;}}
     for(let c=0;c<3;c++)for(let j=0;j<d;j++)w[c][j]-=.16*(grad[c][j]/train.length+(j<d-1?.04*w[c][j]:0));
   }
   return predict;
 }
 function nearest(z,train){
   const best=[];for(const a of train){let d=0;for(let j=0;j<z.length;j++)d+=(z[j]-a.z[j])**2;if(best.length<K||d<best[best.length-1].d){const p={d,a};let j=best.length;while(j&&best[j-1].d>d)j--;best.splice(j,0,p);if(best.length>K)best.pop();}}
   return{p:shares(best.map(x=>x.a)),distance:mean(best.map(x=>Math.sqrt(x.d/z.length))),returns:best.map(x=>x.a.r)};
 }
 function makeFamily(samples,features){
   const s=samples.map(a=>({...a,x:features[a.i]})),sc=scale(s),train=s.map(a=>({...a,z:standard(a.x,sc)})),predict=logistic(train);
   return i=>{const z=standard(features[i],sc),a=nearest(z,train),b=predict(z);return{analog:a.p,logistic:b,ensemble:a.p.map((x,j)=>(x+b[j])/2),distance:a.distance,returns:a.returns};};
 }
 const TYPES=['analog','logistic','ensemble'],KEYS=['base',...['legacy','mtf'].flatMap(f=>TYPES.map(k=>f+'_'+k))];
 function fit(rows,f0,f1,h){
   const n=rows.length,cut1=Math.floor(n*.55),cut2=Math.floor(n*.75);
   const sample=i=>{const r=simple(rows[i+h][4],rows[i][4]);return{i,y:E.clazz(r,h),r}};
   // Exact same anchors, training intervals and labels for both feature families.
   const section=(from,to)=>{const a=[];for(let i=from;i+h<to;i+=h)a.push(sample(i));return a};
   const tr=section(T.WARM,cut1),tune=section(cut1,cut2),test=section(cut2,n);
   if(!tr.length||!tune.length||!test.length)throw Error('Недостаточно истории для разделения');
   const base=shares(tr),legacy=makeFamily(tr,f0),mtf=makeFamily(tr,f1);
   const infer=i=>{const a=legacy(i),b=mtf(i),p={base};for(const k of TYPES){p['legacy_'+k]=a[k];p['mtf_'+k]=b[k];}return{p,legacy:a,mtf:b}};
   function score(data){
     const scores=Object.fromEntries(KEYS.map(k=>[k,0])),hits=Object.fromEntries(KEYS.map(k=>[k,0])),diffs=[],dist={legacy:[],mtf:[]};
     for(const s of data){const a=infer(s.i),d={};for(const f of ['legacy','mtf'])dist[f].push(a[f].distance);
       for(const k of KEYS){const p=a.p[k];d[k]=E.loss(p,s.y);scores[k]+=d[k];hits[k]+=E.winner(p)===s.y?1:0;}diffs.push(d);
     }for(const k of KEYS){scores[k]/=data.length;hits[k]/=data.length}return{scores,hits,diffs,dist};
   }
   const val=score(tune);
   const bestIn=f=>TYPES.map(k=>f+'_'+k).reduce((a,b)=>val.scores[b]<val.scores[a]?b:a);
   const legacyBest=bestIn('legacy'),mtfBest=bestIn('mtf');
   // Fixed prior rule; the holdout cannot select, fit or switch a candidate.
   const family=val.scores[legacyBest]-val.scores[mtfBest]>=.003?'mtf':'legacy',best=family==='mtf'?mtfBest:legacyBest;
   const hold=score(test),last=infer(n-1),p=last.p[best],sorted=p.slice().sort((a,b)=>b-a),edge=hold.scores.base-hold.scores[best];
   const parts=[hold.diffs.slice(0,Math.floor(test.length/2)),hold.diffs.slice(Math.floor(test.length/2))].map(a=>mean(a.map(x=>x.base-x[best])));
   const gate={sample:test.length>=60,tuning:val.scores.base-val.scores[best]>=.005,holdout:edge>=.01,stable:parts.every(x=>x>0),
     support:last[family].distance<=q(val.dist[family],.95),separation:sorted[0]-sorted[1]>=.08,
     nonDegrade:family==='legacy'||hold.scores[mtfBest]<=hold.scores[legacyBest]};
   const reason=Object.entries(gate).filter(([,v])=>!v).map(([k])=>({sample:'мало независимых интервалов',tuning:'нет преимущества на настройке',holdout:'нет преимущества на контроле',stable:'преимущество нестабильно',support:'ситуация вне типичной истории',separation:'сценарии слишком близки',nonDegrade:'MTF ухудшил контроль относительно базовых признаков'}[k]));
   const usable=reason.length===0,baselineRange=[q(tr.map(x=>x.r),.2),q(tr.map(x=>x.r),.8)],returns=last[family].returns;
   return{horizon:h*5,band:BAND[h],usable,reason,model:best,family,p:usable?p:null,base,range:usable?[q(returns,.2),q(returns,.8)]:null,median:usable?q(returns,.5):null,baselineRange,
     trainCount:tr.length,tuneCount:tune.length,testCount:test.length,tuning:val.scores,holdout:hold.scores,accuracy:hold.hits[best],baseAccuracy:hold.hits.base,edge,parts,gate,
     comparison:{legacyBest,mtfBest,tuneLegacy:val.scores[legacyBest],tuneMtf:val.scores[mtfBest],holdLegacy:hold.scores[legacyBest],holdMtf:hold.scores[mtfBest]},
     trainLastLabel:rows[tr.at(-1).i+h][0]+STEP,tuneFirst:rows[tune[0].i][0]+STEP,tuneLastLabel:rows[tune.at(-1).i+h][0]+STEP,testFirst:rows[test[0].i][0]+STEP};
 }
 function analyze(rows,progress=()=>{}){
   E.validate(rows);rows=rows.slice(-N);const extra=T.featureMatrix(rows),f0=new Array(rows.length),f1=new Array(rows.length);
   for(let i=T.WARM;i<rows.length;i++){if(!extra[i]||extra[i].length!==9||!extra[i].every(Number.isFinite))throw Error('Недостаточно данных старших таймфреймов');f0[i]=E.vector(rows,i);f1[i]=f0[i].concat(extra[i]);}
   const results=[];for(const h of H){progress(h*5);results.push(fit(rows,f0,f1,h));}
   return{version:'3.7',anchor:rows.at(-1)[0]+STEP,reference:rows.at(-1)[4],first:rows[0][0],count:rows.length,results};
 }
 return Object.freeze({...E,analyze,MTF_WARM:T.WARM});
})();
