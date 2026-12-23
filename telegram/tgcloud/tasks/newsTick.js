import {fetch,kv,cache} from 'sdk';
import {dueIds,updateSource,getReactions} from '../lib/news_fetch.js';
import {MIN} from '../lib/news_core.js';
// Each invocation covers two fixed sources. Lock is advisory; KV CAS prevents lost updates.
export default async function(){
 const now=Date.now(),slot=Math.floor(now/(5*MIN));
 if(!await cache.add('cc-news-slot:'+slot,1,{ttl:900}))return{status:'duplicate'};
 let prices=null;try{prices=await getReactions(fetch);}catch{}
 const results=[];for(const id of dueIds(now))results.push(await updateSource(id,kv,fetch,Date.now,prices));
 return{status:'scanned',results,marketReaction:!!prices};
}
