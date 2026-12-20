/* CRYPTO CORE 3.5 — fixed, auditable historical analogue classifier.
   Inputs MUST be contiguous closed 5-minute mainnet candles. No orders; no
   random values, price targets from invented data, or model fitting to future bars. */
'use strict';
globalThis.Forecast35=(()=>{
  const STEP=300000, N=2400, MIN_FEATURE=24, HORIZONS=[3,6,12], BAND=0.15, K=35;
  const percent=(a,b)=>100*(a/b-1);
  function validate(rows){
    if(!Array.isArray(rows)||rows.length!==N)throw Error('Для прогноза нужны 2400 последовательных закрытых свечей 5m');
    for(let i=0;i<rows.length;i++){
      const r=rows[i];
      if(!Array.isArray(r)||r.length<6||!r.slice(0,6).every(Number.isFinite)||r[0]<=0||r[0]%STEP!==0||r.slice(1,5).some(x=>x<=0)||r[5]<0||r[2]<Math.max(r[1],r[4])||r[3]>Math.min(r[1],r[4])||(i&&r[0]-rows[i-1][0]!==STEP))throw Error('История содержит пропуски или повреждённые свечи');
    }
    return true;
  }
  function vector(r,i){
    if(i<MIN_FEATURE||i>=r.length)throw Error('Недостаточно предшествующих свечей');
    const p=r[i][4], a=r.slice(i-19,i+1), avg=a.reduce((s,x)=>s+x[4],0)/20;
    const sd=Math.sqrt(a.reduce((s,x)=>s+(x[4]-avg)**2,0)/20);
    let g=0,l=0,atr=0,volume=0,variance=0;
    for(let j=i-13;j<=i;j++){const v=r[j][4]-r[j-1][4];g+=Math.max(0,v);l+=Math.max(0,-v);atr+=Math.max(r[j][2]-r[j][3],Math.abs(r[j][2]-r[j-1][4]),Math.abs(r[j][3]-r[j-1][4]));}
    for(let j=i-12;j<i;j++)volume+=r[j][5];
    const rets=[];for(let j=i-11;j<=i;j++)rets.push(percent(r[j][4],r[j-1][4]));
    const mean=rets.reduce((s,x)=>s+x,0)/12;for(const x of rets)variance+=(x-mean)**2;
    return [percent(p,r[i-1][4]),percent(p,r[i-3][4]),percent(p,r[i-12][4]),sd?(p-avg)/sd:0,g+l?100*g/(g+l)-50:0,100*atr/(14*p),Math.sqrt(variance/12),Math.log1p(volume>0?r[i][5]/(volume/12):0)];
  }
  const klass=r=>r>BAND?0:r< -BAND?2:1;
  const fitScale=train=>{
    const d=train[0].x.length,m=Array(d).fill(0),s=Array(d).fill(0);
    for(const a of train)for(let j=0;j<d;j++)m[j]+=a.x[j]/train.length;
    for(const a of train)for(let j=0;j<d;j++)s[j]+=(a.x[j]-m[j])**2/train.length;
    return {m,s:s.map(x=>Math.sqrt(x)||1)};
  };
  const transform=(x,sc)=>x.map((v,j)=>(v-sc.m[j])/sc.s[j]);
  function dist(a,b){let q=0;for(let i=0;i<a.length;i++)q+=(a[i]-b[i])**2;return Math.sqrt(q/a.length);}
  function shares(ex){const f=[1,1,1];for(const e of ex)f[e.y]++;return f.map(x=>x/(ex.length+3));}
  const most=p=>p.reduce((best,n,i)=>n>p[best]?i:best,0);
  const loss=(p,y)=>p.reduce((s,v,i)=>s+(v-(i===y?1:0))**2,0);
  function quantile(sorted,q){let i=(sorted.length-1)*q,lo=Math.floor(i);return sorted[lo]+(sorted[Math.ceil(i)]-sorted[lo])*(i-lo);}
  function fit(rows,h){
    const train=[],test=[],split=Math.floor(rows.length*.7);
    function sample(i){const r=percent(rows[i+h][4],rows[i][4]);return {i,x:vector(rows,i),r,y:klass(r)};}
    // Non-overlapping label intervals, strict chronological boundary. Last training label strictly precedes first test anchor.
    for(let i=MIN_FEATURE;i+h<split;i+=h)train.push(sample(i));
    for(let i=split;i+h<rows.length;i+=h)test.push(sample(i));
    if(train.length<80||test.length<40)return {usable:false,reason:'Мало независимых интервалов',trainCount:train.length,testCount:test.length};
    const sc=fitScale(train),tr=train.map(a=>({...a,z:transform(a.x,sc)})),base=shares(tr);
    function neighbors(x){
      const z=transform(x,sc),near=tr.map(a=>({a,d:dist(z,a.z)})).sort((a,b)=>a.d-b.d).slice(0,K);
      return {p:shares(near.map(n=>n.a)),d:near.reduce((s,n)=>s+n.d,0)/near.length,returns:near.map(n=>n.a.r).sort((a,b)=>a-b)};
    }
    let brier=0,baseBrier=0,hits=0,baseHits=0;
    const distances=[];
    for(const o of test){const n=neighbors(o.x);brier+=loss(n.p,o.y);baseBrier+=loss(base,o.y);hits+=most(n.p)===o.y?1:0;baseHits+=most(base)===o.y?1:0;distances.push(n.d);}
    brier/=test.length;baseBrier/=test.length;
    const latest=neighbors(vector(rows,rows.length-1)),p=latest.p,sort=p.slice().sort((a,b)=>b-a),support=quantile(distances.sort((a,b)=>a-b),.90);
    // Fixed gates. No optimizing these thresholds against the displayed holdout.
    const improved=baseBrier-brier>=.01;
    const supported=latest.d<=support;
    const decisive=sort[0]-sort[1]>=.08;
    const usable=improved&&supported&&decisive;
    return {horizon:h*5,usable,reason:!improved?'Модель не улучшила базовую частоту на отложенной истории':!supported?'Текущая ситуация нетипична для проверенной истории':!decisive?'Различие между сценариями недостаточно':'Проверка пройдена',
      trainCount:train.length,testCount:test.length,neighbors:K,brier,baseBrier,accuracy:hits/test.length,baseAccuracy:baseHits/test.length,
      p,base,direction:usable?most(p):null,range:usable?[quantile(latest.returns,.2),quantile(latest.returns,.8)]:null,median:usable?quantile(latest.returns,.5):null,
      trainLastLabel:rows[train.at(-1).i+h][0]+STEP,testFirstAnchor:rows[test[0].i][0]+STEP};
  }
  function analyze(rows){
    validate(rows);
    const anchor=rows.at(-1)[0]+STEP,reference=rows.at(-1)[4];
    const results=HORIZONS.map(h=>fit(rows,h));
    return {anchor,reference,first:rows[0][0],count:rows.length,results};
  }
  return Object.freeze({analyze,validate,vector,klass,STEP,N,BAND});
})();
