import {verifyRows} from './public-market.js';
// Same 300-bar cache keys as 4.2.3. Up to 3 adjacent missing pages share one
// public request; each cached value is independently verified and below 64 KB.
const BARS=300,TTL=3*86400;
export async function collect(api,cache,m,p,anchor,budget=4,options={}){
 const batch=Math.max(1,Math.min(3,Number.isInteger(options.batch)?options.batch:1)),parallel=Math.max(1,Math.min(2,Number.isInteger(options.parallel)?options.parallel:1));
 const first=anchor-p.count*p.step,span=BARS*p.step,parts=[];
 for(let t=Math.floor(first/span)*span;t<anchor;t+=span){const end=Math.min(t+span,anchor),start=Math.max(t,first);parts.push({start,end,key:`cc42:${m.source}:${m.symbol}:${p.minutes}:${start}:${end}`,full:end-start===span});}
 const stable=parts.filter(x=>x.full),partials=parts.filter(x=>!x.full),map=new Map();
 for(let i=0;i<stable.length;i+=75){const group=stable.slice(i,i+75);const vals=await cache.getMany(group.map(x=>x.key));for(let j=0;j<group.length;j++){const v=vals[j];if(v!==null&&v!==undefined){try{verifyRows(v,p,group[j].start,group[j].end);map.set(group[j].key,v);}catch{}}}}
 let requests=0;
 if(options.fetchStable!==false){
  const groups=[];
  for(const part of [...stable].reverse()){
   if(map.has(part.key))continue;
   const last=groups.at(-1);
   if(last&&last.length<batch&&part.end===last.at(-1).start)last.push(part);else groups.push([part]);
  }
  for(let i=0;i<Math.min(groups.length,budget);i+=parallel){
   const work=groups.slice(i,Math.min(i+parallel,budget));requests+=work.length;
   // All successes can be cached even if another query in this wave fails.
   // Return an error only after successful writes finish; no partial history becomes a signal.
   const results=await Promise.allSettled(work.map(async group=>{
     const start=group.at(-1).start,end=group[0].end,rows=await api.candles(p,start,end);verifyRows(rows,p,start,end);
     for(const part of group){const a=(part.start-start)/p.step,b=(part.end-start)/p.step,chunk=rows.slice(a,b);verifyRows(chunk,p,part.start,part.end);if(JSON.stringify(chunk).length>60000)throw Error('Страница истории превышает размер кеша');await cache.set(part.key,chunk,{ttl:TTL});map.set(part.key,chunk);}
   }));
   const failed=results.find(r=>r.status==='rejected');if(failed)throw failed.reason;
  }
 }
 if(!options.stableOnly&&stable.every(x=>map.has(x.key)))for(const part of partials){if(requests>=budget)break;const rows=await api.candles(p,part.start,part.end);verifyRows(rows,p,part.start,part.end);requests++;map.set(part.key,rows);}
 const ready=parts.reduce((sum,x)=>sum+(map.get(x.key)?.length||0),0),stableReady=stable.reduce((sum,x)=>sum+(map.get(x.key)?.length||0),0),stableCount=stable.reduce((sum,x)=>sum+(x.end-x.start)/p.step,0);
 if(options.stableOnly||ready!==p.count)return {ready,count:p.count,requests,stableReady,stableCount,history:null};
 const rows=parts.flatMap(x=>map.get(x.key));verifyRows(rows,p,first,anchor);return {ready,count:p.count,requests,stableReady,stableCount,history:{anchor,rows}};
}
