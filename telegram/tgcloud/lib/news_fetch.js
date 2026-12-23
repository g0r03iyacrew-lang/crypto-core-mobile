import {FEEDS,parseFeed,MIN,IDS,empty,merge,failed,reaction,summary} from './news_core.js';
import {market} from './public-market.js';
export const key=id=>'cc-news-v1:'+id;
export async function collectSource(id,fetcher,now=Date.now){
 if(!Object.hasOwn(FEEDS,id))throw Error('Источник не разрешён');
 const src=FEEDS[id],r=await fetcher(src.url,{method:'GET',headers:{Accept:src.kind==='rss'?'application/rss+xml, application/atom+xml, application/xml, text/xml':'application/json'},redirect:'follow'});
 if(!r.ok)throw Error('HTTP '+r.status);
 const length=Number(r.headers?.get?.('content-length'));if(length>2000000)throw Error('Ответ слишком большой');
 const body=src.kind==='rss'?await r.text():await r.json();
 return parseFeed(id,body,now());
}
export async function getReactions(fetcher,now=Date.now){
 const api=market({source:'global',symbol:'BTCUSDT'},fetcher,now);
 const clock=await api.time(),anchor=Math.floor((clock-5000)/MIN)*MIN;
 const rows=await api.candles({minutes:1,step:MIN},anchor-180*MIN,anchor);
 return {rows,anchor};
}
export function dueIds(now){const bucket=Math.floor(now/(5*MIN)),i=(bucket*2)%IDS.length;return [IDS[i],IDS[(i+1)%IDS.length]];}
export async function updateSource(id,store,fetcher,now=Date.now,prices=null){
 let prior=await store.get(key(id)),data=null,error='';
 try{data=await collectSource(id,fetcher,now);}catch(e){error=String(e?.message||'Источник недоступен').slice(0,120);}
 for(let attempt=0;attempt<3;attempt++){
   const at=now();let next=data?merge(prior,data,at):failed(prior,error,at);
   if(prices)next.events=reaction(next.events,prices.rows,prices.anchor,at);
   const result=await store.compareAndSwap(key(id),prior,next);
   if(result.ok)return {id,ok:!!data,count:next.events.length,error:next.error};
   prior=result.value;
 }
 return {id,ok:false,count:0,error:'Конфликт сохранения; следующая проверка'};
}
export async function readNews(store,now=Date.now()){return summary(await store.getMany(IDS.map(key)),now);}
