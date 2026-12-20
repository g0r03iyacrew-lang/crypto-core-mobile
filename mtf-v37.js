/* CRYPTO CORE 3.7 — causal, UTC-aligned multi-timeframe OHLCV + trend indicators. */
'use strict';
globalThis.MTF37=(()=>{
 const STEP=300000,FRAMES=Object.freeze([1,3,12,48,288]),MODEL_FRAMES=Object.freeze([3,12,48]),WARM=48*43;
 const pct=(a,b)=>100*(a/b-1), clamp=(n,lo,hi)=>Math.max(lo,Math.min(hi,n));
 function aggregate(rows,n){
   if(!FRAMES.includes(n))throw Error('Неподдерживаемый таймфрейм');
   const interval=n*STEP,out=[];let group=null;
   for(const a of rows){
     const key=Math.floor(a[0]/interval)*interval;
     if(!group||group.a[0]!==key){
       group={a:[key,a[1],a[2],a[3],a[4],a[5]],last:a[0],count:1,complete:a[0]===key};
     }else{
       group.complete=group.complete&&a[0]===group.last+STEP;group.last=a[0];group.count++;
       group.a[2]=Math.max(group.a[2],a[2]);group.a[3]=Math.min(group.a[3],a[3]);group.a[4]=a[4];group.a[5]+=a[5];
     }
     if(group.complete&&group.count===n&&group.last===key+interval-STEP)out.push(group.a);
   }
   return out;
 }
 function indicators(bars,n){
   const out=[];let ef=null,es=null,sf=0,ss=0,trS=0,pS=0,mS=0,gS=0,lS=0,dxSum=0,adx=null;
   for(let i=0;i<bars.length;i++){
     const a=bars[i],p=a[4],prev=bars[i-1];
     if(i<8)sf+=p;if(i===7)ef=sf/8;else if(i>7)ef+=(p-ef)*2/9;
     if(i<21)ss+=p;if(i===20)es=ss/21;else if(i>20)es+=(p-es)*2/22;
     let atr=null,diPlus=null,diMinus=null,rsi=null;
     if(prev){
       const tr=Math.max(a[2]-a[3],Math.abs(a[2]-prev[4]),Math.abs(a[3]-prev[4]));
       const up=a[2]-prev[2],down=prev[3]-a[3],plus=up>down&&up>0?up:0,minus=down>up&&down>0?down:0,d=p-prev[4],g=Math.max(d,0),l=Math.max(-d,0);
       if(i<=14){trS+=tr;pS+=plus;mS+=minus;gS+=g;lS+=l;}else{trS+=tr-trS/14;pS+=plus-pS/14;mS+=minus-mS/14;gS+=g-gS/14;lS+=l-lS/14;}
       if(i>=14){
         atr=trS/14;diPlus=trS>0?100*pS/trS:0;diMinus=trS>0?100*mS/trS:0;rsi=gS+lS>0?100*gS/(gS+lS):50;
         const sum=diPlus+diMinus,dx=sum>0?100*Math.abs(diPlus-diMinus)/sum:0;
         if(i<=27)dxSum+=dx;
         if(i===27)adx=dxSum/14;else if(i>27)adx+=(dx-adx)/14;
       }
     }
     const ready=es!==null&&adx!==null&&atr!==null, gap=ready?(atr>0?(ef-es)/atr:0):null;
     let direction=null,regime=null;
     if(ready){
       const deadband=Math.max(.15*atr,p*.00005);
       direction=ef-es>deadband&&p>es&&diPlus>diMinus?1:es-ef>deadband&&p<es&&diMinus>diPlus?-1:0;
       regime=adx>=25?(direction?'trend':'mixed'):adx<18?'range':'transition';
     }
     out.push({time:a[0]+n*STEP,ready,close:p,ema8:ef,ema21:es,atrPct:atr===null?null:100*atr/p,rsi,adx,
       diPlus,diMinus,gapATR:gap,direction,regime,change:prev?pct(p,prev[4]):null});
   }
   return out;
 }
 function compile(rows, frames=FRAMES){
   const out={};for(const n of frames){const bars=aggregate(rows,n);out[n]={bars,series:indicators(bars,n)};}return out;
 }
 function agreement(frames){
   const valid=frames.filter(x=>x.ready),up=valid.filter(x=>x.direction===1).length,down=valid.filter(x=>x.direction===-1).length,neutral=valid.length-up-down,available=valid.length;
   let key='unknown';if(available){if(up&&down)key='conflict';else if(up===available||down===available)key=up?'up':'down';else if(up>available/2||down>available/2)key=up?'leanUp':'leanDown';else key='mixed';}
   return{key,available,up,down,neutral,conflict:up>0&&down>0};
 }
 function snapshot(rows,compiled=compile(rows)){
   const frames=FRAMES.map(n=>({n,bars:compiled[n].bars.length,...(compiled[n].series.at(-1)||{ready:false,time:null})}));
   return{anchor:rows.at(-1)?.[0]+STEP||null,frames,agreement:agreement(frames)};
 }
 function featureMatrix(rows){
   const compiled=compile(rows,MODEL_FRAMES),cursor=MODEL_FRAMES.map(()=>-1),features=new Array(rows.length);
   for(let i=0;i<rows.length;i++){
     const cutoff=rows[i][0]+STEP,a=[];let ready=true;
     for(let j=0;j<MODEL_FRAMES.length;j++){
       const s=compiled[MODEL_FRAMES[j]].series;
       while(cursor[j]+1<s.length&&s[cursor[j]+1].time<=cutoff)cursor[j]++;
       const t=s[cursor[j]];if(!t?.ready){ready=false;break;}
       a.push(clamp(t.gapATR,-8,8),(t.diPlus-t.diMinus)/100,t.adx/100);
     }
     if(ready)features[i]=a;
   }
   // A feature is emitted only after its timeframe candle closes.
   return features;
 }
 return Object.freeze({STEP,FRAMES,MODEL_FRAMES,WARM,aggregate,indicators,compile,snapshot,agreement,featureMatrix});
})();
