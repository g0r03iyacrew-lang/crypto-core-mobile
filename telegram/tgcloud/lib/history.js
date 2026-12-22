import {verifyRows} from './public-market.js';
// Fixed, closed UTC pages. Full pages cached independently, latest partial page never cached.
// Fetch at most 4 missing pages per invocation. Missing/evicted data never becomes a signal.
const BARS=300,TTL=3*86400;
export async function collect(api,cache,m,p,anchor,budget=4){
 const first=anchor-p.count*p.step,span=BARS*p.step,parts=[];
 for(let t=Math.floor(first/span)*span;t<anchor;t+=span){const end=Math.min(t+span,anchor),start=Math.max(t,first);parts.push({start,end,key:`cc42:${m.source}:${m.symbol}:${p.minutes}:${start}:${end}`,full:end-start===span});}
 // First partial page may change as the window rolls. Fetch it only after the stable pages.
 const stable=parts.filter(x=>x.full),partials=parts.filter(x=>!x.full),map=new Map();
 for(let i=0;i<stable.length;i+=75){const group=stable.slice(i,i+75);const vals=await cache.getMany(group.map(x=>x.key));for(let j=0;j<group.length;j++){const v=vals[j];if(v!==null&&v!==undefined){try{verifyRows(v,p,group[j].start,group[j].end);map.set(group[j].key,v);}catch{}}}}
 let requests=0;for(const part of [...stable].reverse()){if(map.has(part.key))continue;if(requests>=budget)break;const rows=await api.candles(p,part.start,part.end);requests++;if(JSON.stringify(rows).length>60000)throw Error('Страница истории превышает размер кеша');await cache.set(part.key,rows,{ttl:TTL});map.set(part.key,rows);}
 if(stable.every(x=>map.has(x.key)))for(const part of partials){if(requests>=budget)break;const rows=await api.candles(p,part.start,part.end);requests++;map.set(part.key,rows);}
 const ready=parts.reduce((sum,x)=>sum+(map.get(x.key)?.length||0),0);if(ready!==p.count)return {ready,count:p.count,requests,history:null};const rows=parts.flatMap(x=>map.get(x.key));verifyRows(rows,p,first,anchor);return {ready,count:p.count,requests,history:{anchor,rows}};
}
