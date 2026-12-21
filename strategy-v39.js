/* CRYPTO CORE 3.9 - prospective paper strategy screening. No private API. */
'use strict';
globalThis.Strategy39=(()=>{
 const STEP=300000,N=12960,WARM=300;
 const RULES=Object.freeze([{id:'breakout',name:'Пробой 20 свечей',bars:6},{id:'pullback',name:'Откат в тренде',bars:6},{id:'rebound',name:'Отскок RSI',bars:12},{id:'momentum',name:'Импульс объёма',bars:6}].map(Object.freeze));
 const defaults=Object.freeze({capital:1000,size:100,feePct:.1,stopPct:1,takePct:2,slipPct:.08});
 const finite=x=>typeof x==='number'&&Number.isFinite(x),day=t=>Math.floor(t/86400000);
 function config(c){if(!c||!finite(c.capital)||c.capital<10||c.capital>1e8||!finite(c.size)||c.size<1||c.size>c.capital*.1+1e-8||!finite(c.feePct)||c.feePct<0||c.feePct>5||!finite(c.stopPct)||c.stopPct<.1||c.stopPct>5||!finite(c.takePct)||c.takePct<.1||c.takePct>10||!finite(c.slipPct)||c.slipPct<.03||c.slipPct>1)throw Error('Размер входа ≤10% капитала; проверьте параметры');return {...c};}
 function validate(rows){if(!Array.isArray(rows)||rows.length<WARM+1)throw Error('Недостаточно закрытых свечей');for(let i=0;i<rows.length;i++){const r=rows[i];if(!Array.isArray(r)||r.length<6||!r.slice(0,6).every(finite)||r[0]%STEP!==0||r[0]<=0||i&&r[0]!==rows[i-1][0]+STEP||Math.min(...r.slice(1,5))<=0||r[2]<Math.max(r[1],r[4])||r[3]>Math.min(r[1],r[4])||r[5]<0)throw Error('Повреждённая или неполная история');}}
 function indicators(rows){validate(rows);let fast=rows[0][4],slow=fast,gain=0,loss=0,vol=0;const out=[];for(let i=0;i<rows.length;i++){const r=rows[i],c=r[4],prev=rows[Math.max(0,i-1)][4];fast+=2/9*(c-fast);slow+=2/37*(c-slow);const change=c-prev;if(i<=14){gain+=Math.max(change,0)/14;loss+=Math.max(-change,0)/14;}else{gain=(gain*13+Math.max(change,0))/14;loss=(loss*13+Math.max(-change,0))/14;}const rsi=loss===0?(gain===0?50:100):100-100/(1+gain/loss);if(i>=1)vol+=rows[i-1][5];if(i>20)vol-=rows[i-21][5];let high=-Infinity;for(let j=Math.max(0,i-20);j<i;j++)high=Math.max(high,rows[j][2]);const avg=vol/Math.min(i,20),prior=out[i-1];const ratio=avg>0?r[5]/avg:0,up=fast>slow&&c>slow;const ready=i>=WARM;out.push({fast,slow,rsi,ratio,up,signals:{breakout:ready&&up&&c>high&&ratio>=1.15,pullback:ready&&up&&prior&&prior.fast>prior.slow&&prev<=prior.fast&&c>fast,rebound:ready&&prior&&prior.rsi<=35&&rsi>35&&c>prev,momentum:ready&&up&&ratio>=1.6&&c/prev-1>=.0025}});}return out;}
 function fillTrade(rows,entry,rule,c,slipMult=1){
  const slip=c.slipPct/100*slipMult,f=c.feePct/100;const entryPrice=rows[entry][1]*(1+slip),stop=entryPrice*(1-c.stopPct/100),take=entryPrice*(1+c.takePct/100),last=entry+rule.bars-1;let exit=last,raw=rows[last][4],why='horizon';
  for(let i=entry;i<=last;i++){const [,o,h,l]=rows[i];if(o<=stop){exit=i;raw=o;why='stop-gap';break;}if(o>=take){exit=i;raw=take;why='take';break;}if(l<=stop){exit=i;raw=stop;why='stop';break;}if(h>=take){exit=i;raw=take;why='take';break;}}
  const exitPrice=raw*(1-slip),gross=raw/rows[entry][1]-1,net=exitPrice*(1-f)/(entryPrice*(1+f))-1;
  return{entry,exit,entryPrice,exitPrice,gross,net,why,closedAt:rows[exit][0]+STEP};
 }
 function risk({cash,peak,cap,dayPnl,entries,lastLoss},now){if(cash<=0||cash<=peak*.97||cash<=cap*.97)return 'Лимит просадки 3%';if(dayPnl<=-cap*.01)return 'Дневной убыток 1%';if(entries>=8)return 'Лимит 8 входов в сутки';if(lastLoss&&now-lastLoss<900000)return 'Пауза 15 минут после убытка';return '';}
 function simulate(rows,ind,rule,c,from,to,slipMult=1){
  let cash=c.capital,peak=cash,dd=0,dayKey=-1,dayPnl=0,entries=0,lastLoss=0,n=0,wins=0,positive=0,negative=0,netSum=0,grossSum=0,blocks=0,first=null,last=null;
  for(let i=Math.max(from,WARM);i+rule.bars<to;i++){const now=rows[i+1][0],d=day(now);if(d!==dayKey){dayKey=d;entries=0;dayPnl=0;}if(!ind[i].signals[rule.id])continue;if(risk({cash,peak,cap:c.capital,dayPnl,entries,lastLoss},now)){blocks++;continue;}
   const trade=fillTrade(rows,i+1,rule,c,slipMult),size=Math.min(c.size,cash*.1),pnl=size*trade.net;if(size<1)break;entries++;n++;if(first===null)first=now;last=trade.closedAt;netSum+=trade.net;grossSum+=trade.gross;cash+=pnl;peak=Math.max(peak,cash);dd=Math.max(dd,(peak-cash)/peak);if(pnl>0){wins++;positive+=pnl;}else if(pnl<0){negative-=pnl;lastLoss=trade.closedAt;}
   const exitDay=day(trade.closedAt);if(exitDay!==dayKey){dayKey=exitDay;entries=0;dayPnl=0;}dayPnl+=pnl;i=trade.exit-1; // restart with the last now-closed bar, no overlap
  }
  return{n,wins,netPct:(cash/c.capital-1)*100,meanPct:n?netSum/n*100:null,grossMeanPct:n?grossSum/n*100:null,pf:negative>0?positive/negative:null,ddPct:dd*100,blocks,first,last};
 }
 function enough(s,min){return s.n>=min&&s.netPct>0&&s.meanPct>=.04&&(s.pf===null?s.wins===s.n:s.pf>=1.1)&&s.ddPct<3;}
 function screen(s){return enough(s.train,20)&&enough(s.tune,10);}
 function select(candidates){const good=candidates.filter(screen).sort((a,b)=>b.tune.netPct-a.tune.netPct||b.tune.meanPct-a.tune.meanPct||a.id.localeCompare(b.id));return good[0]?.id||null;}
 function gate(candidate){if(!candidate)return ['Нет кандидата с положительным обучением и настройкой'];const r=[];if(!enough(candidate.control,10))r.push('Контроль: мало сделок или нет net-преимущества');if(candidate.half1.n<3||candidate.half2.n<3||candidate.half1.netPct<=0||candidate.half2.netPct<=0)r.push('Обе половины контроля не подтверждают результат');if(candidate.stress.n<10||candidate.stress.netPct<=0)r.push('Не выдержан контроль с двойным проскальзыванием');return r;}
 function evaluate(rows,c=defaults){config(c);if(rows.length!==N)throw Error('Нужно ровно 45 суток (12 960 свечей)');const ind=indicators(rows),a=Math.floor(rows.length*.5),b=Math.floor(rows.length*.75),mid=b+Math.floor((rows.length-b)/2);
  // Compute tuning and training only first. No holdout-based candidate selection.
  const candidates=RULES.map(r=>({id:r.id,name:r.name,bars:r.bars,train:simulate(rows,ind,r,c,WARM,a),tune:simulate(rows,ind,r,c,a,b)}));const chosen=select(candidates);for(const q of candidates){const r=RULES.find(x=>x.id===q.id);q.control=simulate(rows,ind,r,c,b,rows.length);q.half1=simulate(rows,ind,r,c,b,mid);q.half2=simulate(rows,ind,r,c,mid,rows.length);q.stress=simulate(rows,ind,r,c,b,rows.length,2);}
  const candidate=candidates.find(x=>x.id===chosen),reasons=gate(candidate);return{anchor:rows.at(-1)[0]+STEP,first:rows[0][0],count:rows.length,chosen,allowed:reasons.length===0,reasons,candidates};}
 function signal(rows,id){const r=RULES.find(x=>x.id===id);if(!r)return null;const i=indicators(rows.slice(-Math.min(rows.length,1500))).at(-1);return{active:!!i.signals[id],anchor:rows.at(-1)[0]+STEP,reference:rows.at(-1)[4],bars:r.bars,rule:id};}
 return Object.freeze({RULES,N,STEP,WARM,defaults,config,indicators,fillTrade,simulate,screen,select,gate,evaluate,signal,risk,day});
})();
