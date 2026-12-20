/* CRYPTO CORE 3.6.1 | purely historical, no market/account I/O. */
'use strict';
globalThis.Engine36=(()=>{
const STEP=300000, N=12960, WARM=288, H=[3,6,12,48], BAND={3:.15,6:.22,12:.30,48:.60}, K=45;
const mean=a=>a.reduce((s,x)=>s+x,0)/a.length;
const ret=(a,b)=>100*Math.log(a/b), simple=(a,b)=>100*(a/b-1);
const q=(a,p)=>{const s=a.slice().sort((x,y)=>x-y),i=(s.length-1)*p,j=Math.floor(i);return s[j]+(s[Math.ceil(i)]-s[j])*(i-j)};
const clazz=(r,h)=>r>BAND[h]?0:r< -BAND[h]?2:1, winner=p=>p.reduce((b,x,i)=>x>p[b]?i:b,0);
function validate(r,min=N){
 if(!Array.isArray(r)||r.length<min)throw Error('Недостаточно закрытых свечей: '+(r?.length||0)+' / '+min);
 for(let i=0;i<r.length;i++){const a=r[i];if(!Array.isArray(a)||a.length!==6||!a.every(Number.isFinite)||a[0]<=0||a[0]%STEP||a[1]<=0||a[4]<=0||a[3]<=0||a[2]<Math.max(a[1],a[4])||a[3]>Math.min(a[1],a[4])||a[5]<0||(i&&a[0]-r[i-1][0]!==STEP))throw Error('Пропуски или повреждение истории');}
 return true;
}
function vector(r,i){
 if(i<WARM||i>=r.length)throw Error('Недостаточно истории признаков');
 const p=r[i][4];let g=0,l=0,atr=0,vol=0,volMean=0,c12=0,c48=0,c288=0,rs=[];
 for(let j=i-287;j<=i;j++){const a=r[j],c=a[4],prev=r[j-1][4];c288+=c;
  if(j>i-48)c48+=c;
  if(j>i-12){c12+=c;rs.push(ret(c,prev));}
  if(j>i-14){g+=Math.max(c-prev,0);l+=Math.max(prev-c,0);atr+=Math.max(a[2]-a[3],Math.abs(a[2]-prev),Math.abs(a[3]-prev));}
  if(j>i-49&&j<i)volMean+=a[5];
  if(j>i-3)vol+=a[5];
 }
 const mr=mean(rs),sd=Math.sqrt(mean(rs.map(x=>(x-mr)**2))),a=r[i],span=a[2]-a[3];
 return [ret(p,r[i-3][4]),ret(p,r[i-12][4]),ret(p,r[i-48][4]),ret(p,r[i-288][4]),ret(p,c12/12),ret(p,c48/48),ret(p,c288/288),g+l?100*g/(g+l)-50:0,100*atr/(14*p),sd,Math.log1p(volMean>0?(vol/3)/(volMean/48):0),span>0?(a[4]-a[3])/span-.5:0];
}
function scale(train){const d=train[0].x.length,m=Array(d).fill(0),v=Array(d).fill(0);for(const s of train)for(let j=0;j<d;j++)m[j]+=s.x[j]/train.length;for(const s of train)for(let j=0;j<d;j++)v[j]+=(s.x[j]-m[j])**2/train.length;return {m,s:v.map(x=>Math.sqrt(x)||1)}}
const standard=(x,s)=>x.map((v,j)=>Math.max(-5,Math.min(5,(v-s.m[j])/s.s[j])));
const shares=a=>{let p=[1,1,1];for(const s of a)p[s.y]++;return p.map(x=>x/(a.length+3))};
const loss=(p,y)=>p.reduce((s,v,i)=>s+(v-(i===y?1:0))**2,0);
function logistic(train){
 const d=train[0].z.length+1,w=Array.from({length:3},()=>new Float64Array(d));
 const predict=z=>{let a=w.map(row=>{let s=row[d-1];for(let j=0;j<d-1;j++)s+=row[j]*z[j];return s}),m=Math.max(...a);a=a.map(v=>Math.exp(v-m));const sum=a.reduce((s,v)=>s+v,0);return a.map(v=>v/sum)};
 for(let ep=0;ep<85;ep++){
  const grad=Array.from({length:3},()=>new Float64Array(d));
  for(const s of train){const p=predict(s.z);for(let c=0;c<3;c++){const e=p[c]-(s.y===c?1:0);for(let j=0;j<d-1;j++)grad[c][j]+=e*s.z[j];grad[c][d-1]+=e;}}
  for(let c=0;c<3;c++)for(let j=0;j<d;j++)w[c][j]-=.16*(grad[c][j]/train.length+(j<d-1?.04*w[c][j]:0));
 }
 return predict;
}
function nearest(z,train){
 const best=[];for(const a of train){let d=0;for(let j=0;j<z.length;j++)d+=(z[j]-a.z[j])**2;if(best.length<K||d<best[best.length-1].d){const p={d,a};let j=best.length;while(j&&best[j-1].d>d)j--;best.splice(j,0,p);if(best.length>K)best.pop();}}
 return {p:shares(best.map(x=>x.a)),distance:mean(best.map(x=>Math.sqrt(x.d/z.length))),returns:best.map(x=>x.a.r)};
}
const mix=(p,q)=>p.map((x,i)=>(x+q[i])/2);
function fit(rows,features,h){
 const n=rows.length,cut1=Math.floor(n*.55),cut2=Math.floor(n*.75);
 const sample=i=>{const r=simple(rows[i+h][4],rows[i][4]);return{i,x:features[i],y:clazz(r,h),r}};
 function section(from,to){const a=[];for(let i=from;i+h<to;i+=h)a.push(sample(i));return a}
 const tr=section(WARM,cut1),tune=section(cut1,cut2),test=section(cut2,n);
 const base=shares(tr),sc=scale(tr),train=tr.map(x=>({...x,z:standard(x.x,sc)})),predict=logistic(train);
 const keys=['analog','logistic','ensemble'];
 const infer=x=>{const z=standard(x,sc),a=nearest(z,train),b=predict(z);return {analog:a.p,logistic:b,ensemble:mix(a.p,b),distance:a.distance,returns:a.returns};};
 function score(set){const scores={base:0,analog:0,logistic:0,ensemble:0},hits={base:0,analog:0,logistic:0,ensemble:0},diffs=[],dist=[];for(const o of set){const p=infer(o.x);dist.push(p.distance);const row={};for(const k of ['base',...keys]){const v=k==='base'?base:p[k];row[k]=loss(v,o.y);scores[k]+=row[k];hits[k]+=winner(v)===o.y?1:0;}diffs.push(row);}
  for(const k of Object.keys(scores)){scores[k]/=set.length;hits[k]/=set.length}return{scores,hits,diffs,dist};}
 const val=score(tune),best=keys.reduce((b,k)=>val.scores[k]<val.scores[b]?k:b,keys[0]),hold=score(test);
 const last=infer(features[n-1]),p=last[best],sorted=p.slice().sort((a,b)=>b-a),edge=hold.scores.base-hold.scores[best];
 const parts=[hold.diffs.slice(0,Math.floor(test.length/2)),hold.diffs.slice(Math.floor(test.length/2))].map(a=>mean(a.map(x=>x.base-x[best])));
 // All thresholds fixed; tuning selects model, held-out period never used to fit or select model.
 const gate={sample:test.length>=60,tuning:val.scores.base-val.scores[best]>=.005,holdout:edge>=.01,stable:parts.every(x=>x>0),support:last.distance<=q(val.dist,.95),separation:sorted[0]-sorted[1]>=.08};
 const reason=Object.entries(gate).filter(([,v])=>!v).map(([k])=>({sample:'мало независимых интервалов',tuning:'нет преимущества на настройке',holdout:'нет преимущества на контрольном периоде',stable:'преимущество нестабильно',support:'ситуация вне типичной истории',separation:'сценарии слишком близки'}[k]));
 const usable=reason.length===0,baselineRange=[q(tr.map(x=>x.r),.2),q(tr.map(x=>x.r),.8)];
 return {horizon:h*5,band:BAND[h],usable,reason,model:best,p:usable?p:null,base,range:usable?[q(last.returns,.2),q(last.returns,.8)]:null,median:usable?q(last.returns,.5):null,baselineRange,
  trainCount:tr.length,tuneCount:tune.length,testCount:test.length,tuning:val.scores,holdout:hold.scores,accuracy:hold.hits[best],baseAccuracy:hold.hits.base,edge,parts,gate,
  trainLastLabel:rows[tr.at(-1).i+h][0]+STEP,tuneFirst:rows[tune[0].i][0]+STEP,tuneLastLabel:rows[tune.at(-1).i+h][0]+STEP,testFirst:rows[test[0].i][0]+STEP};
}
function analyze(rows,progress=()=>{}){
 validate(rows);rows=rows.slice(-N);const f=Array(rows.length);for(let i=WARM;i<rows.length;i++)f[i]=vector(rows,i);
 const results=[];for(const h of H){progress(h*5);results.push(fit(rows,f,h));}
 return{anchor:rows.at(-1)[0]+STEP,reference:rows.at(-1)[4],first:rows[0][0],count:rows.length,results};
}
function context(r){validate(r,WARM+1);const i=r.length-1,p=r[i][4],f=vector(r,i),span=(n)=>{const a=r.slice(-n);return{low:Math.min(...a.map(x=>x[3])),high:Math.max(...a.map(x=>x[2])),change:simple(p,r[i-n][4])}};return {p,anchor:r[i][0]+STEP,rsi:f[7]+50,atr:f[8],volRatio:Math.expm1(f[10]),timeframes:[12,48,288].map(span),regime:f[6]>f[8]? 'Выше средней 24 ч':f[6]< -f[8]?'Ниже средней 24 ч':'Около средней 24 ч'};}
function settle(entry,rows){
 const target=entry.anchor+entry.horizon*60000-STEP,a=rows.find(x=>x[0]===target);if(!a)return null;
 const r=simple(a[4],entry.reference),actual=clazz(r,entry.horizon/5);return {actual,actualPrice:a[4],actualReturn:r,hit:winner(entry.p)===actual,brier:loss(entry.p,actual)};
}
return Object.freeze({STEP,N,WARM,H,BAND,validate,vector,analyze,context,settle,clazz,loss,winner});
})();
