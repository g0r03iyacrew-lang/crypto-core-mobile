import {Strategy40 as S} from './strategy.js';
// Forecast evaluation ONLY. No orders, balances, or private exchange data.
// Horizons in bars of the profile's public timeframe. Fixed target definitions.
export const VERSION=1,WARM=96,MIN_LIVE=30;
export const HORIZONS=Object.freeze({
 scalp:[{id:'m5',bars:5,band:.08,name:'5 минут'},{id:'m15',bars:15,band:.15,name:'15 минут'}],
 day:[{id:'h1',bars:12,band:.30,name:'1 час'},{id:'h4',bars:48,band:.60,name:'4 часа'}],
 swing:[{id:'h12',bars:12,band:.90,name:'12 часов'},{id:'d1',bars:24,band:1.5,name:'1 день'}],
 position:[{id:'d3',bars:18,band:2.5,name:'3 дня'},{id:'d7',bars:42,band:4,name:'7 дней'}]
});
export const forecastKey=(id,m,p)=>'cc44:forecast:'+id+':'+m.source+':'+m.symbol+':'+p.id;
const mean=a=>a.length?a.reduce((s,v)=>s+v,0)/a.length:null;
export const winner=p=>p.reduce((a,v,i)=>v>p[a]?i:a,0);
export const score=(p,y)=>p.reduce((a,x,i)=>a+(x-Number(i===y))**2,0);
export const classify=(ret,band)=>ret>band?0:ret< -band?2:1;
const change=(a,b)=>100*(a/b-1);
// Every feature depends on a fixed window ending at i. No recursive state,
// future candles, or normalization statistics computed over the holdout.
export function features(rows,i,h){
 if(i<WARM||i>=rows.length)throw Error('Недостаточно данных признаков');
 const c=rows[i][4];let ma24=0,ma96=0,tr=0,g=0,l=0,vol=0;
 for(let j=i-95;j<=i;j++){const r=rows[j],prev=rows[j-1][4];ma96+=r[4];if(j>i-24)ma24+=r[4];if(j>i-14){tr+=Math.max(r[2]-r[3],Math.abs(r[2]-prev),Math.abs(r[3]-prev));g+=Math.max(r[4]-prev,0);l+=Math.max(prev-r[4],0);}if(j>=i-20&&j<i)vol+=r[5];}
 const atr=tr/14/c*100,rsi=g+l?100*g/(g+l):50,mom=change(c,rows[i-3][4])/Math.max(atr,.005),trend=c>ma24/24&&ma24/24>ma96/96?'up':c<ma24/24&&ma24/24<ma96/96?'down':'range';
 const momentum=mom>1?'up':mom< -1?'down':'flat',rsiBin=rsi<35?'low':rsi>65?'high':'mid',relative=atr*Math.sqrt(h.bars)/h.band,volatility=relative>1.5?'high':relative<.5?'low':'mid',volume=vol>0&&rows[i][5]>vol/20*1.5?'high':'normal';
 return {trend,keys:[trend+':'+momentum,trend,momentum,rsiBin,volatility,volume]};
}
// Outcome intervals are disjoint *within* a section; the final label must
// precede the next section. Forecast input remains strictly causal.
export function samples(rows,h,from,to){
 const out=[];for(let i=Math.max(WARM,from);i+h.bars<to;i+=h.bars){const ret=change(rows[i+h.bars][4],rows[i][4]);out.push({i,y:classify(ret,h.band),keys:features(rows,i,h).keys});}return out;
}
const count=rows=>{const a=[1,1,1];for(const s of rows)a[s.y]++;return a.map(v=>v/(rows.length+3));};
function fitSet(data,base){
 const maps=Array.from({length:6},()=>({}));for(const s of data)s.keys.forEach((k,i)=>{const a=maps[i][k]??=[0,0,0];a[s.y]++;});return{base,maps,n:data.length};
}
export function fit(data){
 if(!data.length)throw Error('Недостаточно обучающих интервалов');
 const recent=data.slice(-Math.max(1,Math.floor(data.length/2))),base=count(data),recentBase=count(recent);
 return {full:fitSet(data,base),recent:fitSet(recent,base),base,recentBase};
}
const CANDIDATES=['joint','factors','recent'].flatMap(f=>[.5,1].map(alpha=>({id:f+':'+alpha,f,alpha})));
function conditional(model,i,key){
 const a=model.maps[i][key]||[0,0,0],n=a.reduce((s,v)=>s+v,0),prior=24;
 return {p:a.map((v,j)=>(v+prior*model.base[j])/(n+prior)),n};
}
export function predict(model,which,keys,baseKind='base'){
 const f=which.f==='recent'?model.recent:model.full,indices=which.f==='joint'?[0]:[1,2,3,4,5],terms=indices.map(i=>conditional(f,i,keys[i]));
 const p=[0,1,2].map(j=>mean(terms.map(t=>t.p[j]))),baseline=model[baseKind],alpha=which.alpha;
 return {p:p.map((v,j)=>alpha*v+(1-alpha)*baseline[j]),base:baseline.slice(),support:Math.min(...terms.map(t=>t.n))};
}
function assess(data,model,which,baseKind){
 const differences=[],loss=[],base=[],hits=[];
 for(const a of data){const r=predict(model,which,a.keys,baseKind),v=score(r.p,a.y),b=score(r.base,a.y);loss.push(v);base.push(b);differences.push(b-v);hits.push(Number(winner(r.p)===a.y));}
 return{n:data.length,brier:mean(loss),base:mean(base),edge:mean(differences),accuracy:mean(hits),differences};
}
function baselineScore(set,model,kind){return mean(set.map(x=>score(model[kind],x.y)));}
const compact=r=>({n:r.n,brier:r.brier,base:r.base,edge:r.edge,accuracy:r.accuracy});
export function trainHorizon(rows,p,h){
 const n=rows.length,cut=[.4,.55,.75].map(x=>Math.floor(n*x)),[a,b,c]=cut;
 // Two expanding chronological tuning folds, then one untouched 25% holdout.
 const tune=[{train:samples(rows,h,WARM,a),test:samples(rows,h,a,b)},{train:samples(rows,h,WARM,b),test:samples(rows,h,b,c)}];
 if(tune.some(x=>x.train.length<5||x.test.length<2))return{h,unavailable:'Мало раздельных интервалов'};
 const models=tune.map(t=>fit(t.train)),baselines=['base','recentBase'].map(kind=>({kind,loss:mean(tune.map((t,i)=>baselineScore(t.test,models[i],kind)))})).sort((x,y)=>x.loss-y.loss);
 const baseKind=baselines[0].kind,rank=CANDIDATES.map(which=>{const folds=tune.map((t,i)=>assess(t.test,models[i],which,baseKind));return {which,folds:folds.map(compact),edge:mean(folds.map(f=>f.edge))};}).sort((x,y)=>y.edge-x.edge||x.which.id.localeCompare(y.which.id));
 const chosen=rank[0],train=samples(rows,h,WARM,c),model=fit(train),hold=samples(rows,h,c,n),test=assess(hold,model,chosen.which,baseKind);
 const blocks=Array.from({length:4},(_,i)=>mean(test.differences.slice(Math.floor(test.n*i/4),Math.floor(test.n*(i+1)/4))));
 const reasons=[];
 if(test.n<60||chosen.folds.some(x=>x.n<20))reasons.push('Мало неперекрывающихся интервалов');
 if(!(chosen.edge>=.005&&chosen.folds.every(x=>x.edge>0)))reasons.push('Нет устойчивого преимущества на настройке');
 if(!(test.edge>=.01&&blocks.filter(v=>v>0).length>=3))reasons.push('Контроль не подтверждает преимущество');
 // Fit, candidate and baseline were frozen using the first 75%. No holdout
 // probabilities, labels or selection criteria are fed back into model fitting.
 return{h,candidates:rank.map(r=>({id:r.which.id,edge:r.edge,folds:r.folds})),which:chosen.which,baseKind,model,trainCount:train.length,tune:chosen.folds,hold:compact(test),blocks,passed:!reasons.length,reasons,cutoff:rows[c][0]+p.step,trainLastLabel:rows[train.at(-1).i+h.bars][0]+p.step};
}
export function trainProfile(rows,p){
 S.validate(rows,p);const anchor=rows.at(-1)[0]+p.step;
 return{version:VERSION,anchor,period:S.period(p,anchor),count:rows.length,models:Object.fromEntries(HORIZONS[p.id].map(h=>[h.id,trainHorizon(rows,p,h)]))};
}
const blankLedger=()=>({pending:null,n:0,hits:0,loss:0,baseLoss:0,missing:0,lastTarget:0,recent:[],groups:{},bins:{},variants:{},admitted:{},confirmed:{}});
export function blankForecast(p){return{version:VERSION,report:null,ledgers:Object.fromEntries(HORIZONS[p.id].map(h=>[h.id,blankLedger()]))};}
function updateAggregate(a,r){a.n=(a.n||0)+1;a.loss=(a.loss||0)+r.loss;a.baseLoss=(a.baseLoss||0)+r.baseLoss;a.hits=(a.hits||0)+Number(r.hit);}
export function drift(l,variant){
 const v=l.variants?.[variant]||{n:0,loss:0,baseLoss:0,recent:[]},recent=v.recent.slice(-20),edge=mean(recent),allEdge=v.n?(v.baseLoss-v.loss)/v.n:null;
 // Descriptive, not a confidence guarantee; non-overlapping intervals may
 // still be serially dependent. A recent deterioration disables confirmation.
 return{variantN:v.n,edge:allEdge,recentN:recent.length,recentEdge:edge,blocked:recent.length===20&&edge<=0,confirmed:v.n>=MIN_LIVE&&recent.length===20&&edge>0&&allEdge>0};
}
export function canIssue(p,anchor,now){
 // Explicit causal issuance deadline. Forecasts are not created retrospectively.
 const age=now-anchor,limit=p.minutes===1?50000:p.minutes===5?4*60000:12*60000;
 return age>=5000&&age<=limit;
}
export function advance(prior,p,rows,now,news='unknown'){
 S.validate(rows,p,false);const anchor=rows.at(-1)[0]+p.step,first=rows[0][0],s=JSON.parse(JSON.stringify(prior||blankForecast(p)));let changed=false;
 for(const h of HORIZONS[p.id]){
  const l=s.ledgers[h.id];if(l.pending&&anchor>=l.pending.target){
   const f=l.pending,idx=(f.target-p.step-first)/p.step,r=Number.isInteger(idx)&&idx>=0?rows[idx]:null;
   if(r&&r[0]===f.target-p.step&&f.issuedAt<f.target){
    const ret=change(r[4],f.reference),y=classify(ret,h.band),loss=score(f.p,y),baseLoss=score(f.base,y),hit=winner(f.p)===y,ob={at:f.target,issuedAt:f.issuedAt,y,ret,loss,baseLoss,hit,prob:Math.max(...f.p),historicalPassed:f.historicalPassed,model:f.model};
    updateAggregate(l,ob);if(f.passed){l.admitted??={};updateAggregate(l.admitted,ob);}if(f.confirmed){l.confirmed??={};updateAggregate(l.confirmed,ob);}l.variants??={};const variant=l.variants[f.variant]??={n:0,loss:0,baseLoss:0,recent:[]};updateAggregate(variant,ob);variant.recent.push(baseLoss-loss);if(variant.recent.length>20)variant.recent.shift();const bin=String(Math.min(9,Math.floor(ob.prob*10)));l.bins[bin]??={n:0,hits:0,probSum:0};l.bins[bin].n++;l.bins[bin].hits+=Number(hit);l.bins[bin].probSum+=ob.prob;
    for(const k of ['regime:'+f.trend,'news:'+f.news]){l.groups[k]??={};updateAggregate(l.groups[k],ob);}
    l.recent.push(ob);if(l.recent.length>40)l.recent.shift();
   }else l.missing++;
   l.lastTarget=f.target;l.pending=null;changed=true;
  }
  const report=s.report,m=report?.models[h.id];
  if(l.pending||!m?.model||report.period!==S.period(p,anchor)||report.anchor>anchor||anchor<l.lastTarget||!canIssue(p,anchor,now))continue;
  const target=anchor+h.bars*p.step;if(now>=target)continue;
  const f=features(rows,rows.length-1,h),q=predict(m.model,m.which,f.keys,m.baseKind),sorted=q.p.slice().sort((a,b)=>b-a),variant=m.which.id+':'+m.baseKind,d=drift(l,variant);
  const gates={history:m.passed,support:q.support>=20,separation:sorted[0]-sorted[1]>=.08,drift:!d.blocked};
  l.pending={anchor,issuedAt:now,target,reference:rows.at(-1)[4],p:q.p,base:q.base,model:m.which.id,variant,modelAnchor:report.anchor,historicalPassed:m.passed,gates,passed:Object.values(gates).every(Boolean),confirmed:Object.values(gates).every(Boolean)&&d.confirmed,trend:f.trend,news};changed=true;
 }
 return changed?s:prior;
}
export function overviewForecast(state,p,now){
 return HORIZONS[p.id].map(h=>{
  const l=state?.ledgers?.[h.id]||blankLedger(),m=state?.report?.models?.[h.id],f=l.pending,d=drift(l,m?.which?m.which.id+':'+m.baseKind:''),current=!!state?.report&&state.report.period===S.period(p,Math.floor((now-5000)/p.step)*p.step),active=!!f&&f.issuedAt<=now&&f.target>now;
  const {model,...training}=m||{};
  return{...h,minutes:h.bars*p.minutes,current,training:m?training:null,trainedAt:state?.report?.anchor||0,count:p.count,forecast:active?{...f,confirmed:current&&f.confirmed&&!d.blocked,p:current&&f.passed&&!d.blocked?f.p:null}:null,awaitingSettlement:!!f&&!active,live:{n:l.n,admitted:l.admitted?.n||0,confirmedN:l.confirmed?.n||0,missing:l.missing,accuracy:l.n?l.hits/l.n:null,brier:l.n?l.loss/l.n:null,base:l.n?l.baseLoss/l.n:null,...d,bins:Object.entries(l.bins).map(([k,b])=>({bucket:Number(k),n:b.n,expected:b.probSum/b.n,actual:b.hits/b.n})),groups:Object.fromEntries(Object.entries(l.groups).map(([k,b])=>[k,{n:b.n,edge:(b.baseLoss-b.loss)/b.n}]))}};
 });
}
