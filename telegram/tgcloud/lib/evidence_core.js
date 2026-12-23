import {Strategy40 as S} from './strategy.js';
import {Research41 as R} from './research.js';
import {Paper38 as P} from './paper.js';
// Isolated research only. No trades, exchange credentials, or portfolio writes.
export const VERSION=1, SHADOW_SIZE=20, MIN_FORWARD=30;
export const evidenceKey=(kind,owner,m,p)=>'cc43:'+kind+':'+owner+':'+m.source+':'+m.symbol+':'+p.id;
export function historical(rows,p,m){
 S.validate(rows,p);const n=rows.length,ind=R.features(rows,p),rules=R.rules(p),gap=Math.max(...rules.map(r=>r.bars)),ends=[.30,.45,.60,.75].map(x=>Math.floor(n*x)),hold=ends[3];
 const minFold=Math.max(3,Math.ceil(p.controlMin/2)),rank=rules.map(r=>{
  const folds=ends.slice(0,3).map((start,i)=>{
   const end=ends[i+1],train=S.simulate(rows,ind,r,p,S.WARM,start-gap),val=S.simulate(rows,ind,r,p,start,end),stress=S.simulate(rows,ind,r,p,start,end,2);
   return{start:rows[start][0],end:rows[end-1][0]+p.step,train,val,stress};
  });
  const stable=folds.filter(f=>f.train.n>=Math.max(5,Math.ceil(p.trainMin*(f.start-rows[0][0]-gap*p.step)/(n*p.step*.5)))&&f.train.netPct>0&&S.enough(f.val,minFold)&&S.enough(f.stress,minFold)).length;
  const count=folds.reduce((a,f)=>a+f.val.n,0),mean=folds.reduce((a,f)=>a+(f.val.meanPct||0)*f.val.n,0)/Math.max(count,1);
  const meanNet=folds.reduce((a,f)=>a+f.val.netPct,0)/3,worst=Math.min(...folds.map(f=>f.val.netPct));
  return{id:r.id,name:r.name,bars:r.bars,folds,stable,count,mean,meanNet,worst,eligible:stable>=2&&count>=3*minFold&&meanNet>0&&mean>0&&folds.every(f=>f.val.ddPct<8&&f.stress.ddPct<8)};
 }).sort((a,b)=>Number(b.eligible)-Number(a.eligible)||b.stable-a.stable||b.worst-a.worst||b.meanNet-a.meanNet||a.id.localeCompare(b.id));
 // Lock the selection using pre-control folds ONLY. The final quarter is never used to rank it.
 const chosen=rank.find(r=>r.eligible),r=chosen&&rules.find(r=>r.id===chosen.id),mid=hold+Math.floor((n-hold)/2);
 const control=r?{base:S.simulate(rows,ind,r,p,hold,n),stress:S.simulate(rows,ind,r,p,hold,n,2),half1:S.simulate(rows,ind,r,p,hold,mid),half2:S.simulate(rows,ind,r,p,mid,n)}:null;
 const passed=!!control&&S.enough(control.base,p.controlMin)&&S.enough(control.stress,p.controlMin)&&[control.half1,control.half2].every(q=>q.n>=minFold&&q.netPct>0&&q.ddPct<8);
 const anchor=rows.at(-1)[0]+p.step;
 return{version:VERSION,...m,id:p.id,anchor,period:S.period(p,anchor),count:n,purgeBars:gap,controlStart:rows[hold][0],rank,chosen:chosen?.id||null,control,passed,at:Date.now()};
}
const blankStat=()=>({n:0,wins:0,sum:0,loss:0,gain:0,sq:0});
function add(s,v){s.n++;s.wins+=Number(v>0);s.sum+=v;s.sq+=v*v;s.gain+=Math.max(v,0);s.loss+=Math.max(-v,0);}
export function blankShadow(p){return{version:VERSION,anchor:0,lastBook:0,observed:0,rules:Object.fromEntries(R.rules(p).map(r=>[r.id,{pending:null,missed:0,all:blankStat(),groups:{},recent:[]}]))};}
export function newsContext(news,at){
 if(!news||!Array.isArray(news.sources)||!Array.isArray(news.events))return 'unknown';
 // Snapshot only events observed at or before entry, not a retrospective headline lookup.
 if(news.events.some(e=>e.relevant&&!e.baseline&&e.seenAt<=at&&e.seenAt>=at-3600000&&(!e.publishedAt||e.publishedAt<=at)))return 'event';
 return news.sources.filter(s=>s.available&&s.lastSuccess<=at).length>=3?'quiet':'unknown';
}
export function updateShadow(prior,p,m,h,clock,book,now,news='unknown'){
 if(!P.fresh(book,m.source,m.symbol,now)||book.received<=(prior?.lastBook||0))return prior;
 const s=prior?JSON.parse(JSON.stringify(prior)):blankShadow(p);let changed=false;
 // A missing interval can conceal a stop or target. Discard, rather than invent a fill.
 for(const l of Object.values(s.rules))if(l.pending){
  const pos=l.pending;changed=true;
  if(book.received-pos.last>180000){l.missed++;l.pending=null;continue;}
  pos.last=book.received;const why=P.findExit(pos,book,now);if(!why)continue;
  try{
   const fill=P.walkSell(book,pos.qty,S.FEE),v=(fill.total/pos.cost-1)*100;
   add(l.all,v);for(const group of ['regime:'+pos.regime,'news:'+pos.news]){l.groups[group]??=blankStat();add(l.groups[group],v);}
   l.recent.push({at:book.received,opened:pos.opened,ret:v,reason:why,regime:pos.regime,news:pos.news});if(l.recent.length>30)l.recent.shift();l.pending=null;
  }catch{l.missed++;l.pending=null;}
 }
 const actualAnchor=Number.isFinite(clock)&&Math.abs(clock-now)<=10000?Math.floor((clock-5000)/p.step)*p.step:0;
 if(h&&h.anchor===actualAnchor&&h.anchor>s.anchor&&clock-h.anchor>=5000&&clock-h.anchor<=p.age&&h.rows.at(-1)?.[0]+p.step===h.anchor){
  const rows=h.rows.slice(-Math.min(h.rows.length,1500));S.validate(rows,p,false);const f=R.features(rows,p).at(-1);s.anchor=h.anchor;s.observed++;changed=true;
  // Separate, fixed-size experiments; simultaneous signals are NOT aggregate capital.
  if(Math.abs(book.ask/rows.at(-1)[4]-1)<=p.drift&&(book.ask-book.bid)/((book.ask+book.bid)/2)<=.001){
   for(const r of R.rules(p)){
    const l=s.rules[r.id],due=h.anchor+r.bars*p.step;if(!f.signals[r.id]||l.pending||due<=now)continue;
    try{const buy=P.walkBuy(book,SHADOW_SIZE,S.FEE),sell=P.walkSell(book,buy.qty,S.FEE),cost=1-sell.total/buy.total,assumed=1-(1-S.SLIP/100)*(1-S.FEE/100)/((1+S.SLIP/100)*(1+S.FEE/100));if(cost>assumed)continue;
     l.pending={source:m.source,symbol:m.symbol,qty:buy.qty,cost:buy.total,opened:book.received,last:book.received,stop:buy.price*(1-p.stopPct/100),take:buy.price*(1+p.takePct/100),due,regime:f.regime,news};
    }catch{}
   }
  }
 }
 if(!changed)return prior;s.lastBook=book.received;return s;
}
export function reportShadow(s,p){
 if(!s)return null;
 return{observed:s.observed,lastBook:s.lastBook,rules:R.rules(p).map(r=>{
  const q=s.rules[r.id],v=q.all,mean=v.n?v.sum/v.n:null,pf=v.loss?v.gain/v.loss:null;
  // Conservative descriptive threshold; not a confidence guarantee (observations can be dependent).
  const sd=v.n>1?Math.sqrt(Math.max(0,(v.sq-v.sum*v.sum/v.n)/(v.n-1))):null;
  const lower=sd===null?null:mean-2*sd/Math.sqrt(v.n);
  const recent=q.recent.slice(-20),recentMean=recent.length?recent.reduce((a,x)=>a+x.ret,0)/recent.length:null;
  return{id:r.id,name:r.name,n:v.n,wins:v.wins,mean,pf,lower,recentMean,lastResult:q.recent.at(-1)?.at||0,forwardOK:v.n>=MIN_FORWARD&&lower>0&&recent.length===20&&recentMean>0&&(pf===null?v.gain>0:pf>=1.15),pending:!!q.pending,missed:q.missed,groups:Object.fromEntries(Object.entries(q.groups).map(([k,a])=>[k,{n:a.n,mean:a.n?a.sum/a.n:null}]))};
 })};
}

export function preferred(report,live,p,now){if(!report?.passed||report.period!==S.period(p,Math.floor((now-5000)/p.step)*p.step))return null;const q=live?.rules.find(r=>r.id===report.chosen);return q?.forwardOK&&now-q.lastResult<=Math.max(7*S.DAY,p.step*168)?report.chosen:null;}
