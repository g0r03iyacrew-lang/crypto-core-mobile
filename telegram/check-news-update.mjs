// Actual Telegram runtime probe; only public feed metadata and counts are logged.
// Before deployment, no news state is modified. After deployment, seed real sources.
import {getFiles,getTasks,runFunction} from './node_modules/@tgcloud/cli/src/api/endpoints.js';
import {readTasksSummary} from './node_modules/@tgcloud/cli/src/core/tasks.js';
import {readFile,readdir} from 'node:fs/promises';
import path from 'node:path';
const token=process.env.TGCLOUD_TOKEN||'',published=process.env.CHECK_PUBLISHED==='1';
if(!/^app8681209681:[A-Za-z0-9_-]+$/.test(token))throw Error('Incorrect app target');
const remote=(await getFiles(token)).canonical_modules,live=Object.fromEntries(Object.entries(remote).map(([k,v])=>[k.replace(/\.js$/,''),v])),local={};
async function walk(dir,prefix=''){for(const e of await readdir(dir,{withFileTypes:true})){const rel=prefix+e.name,abs=path.join(dir,e.name);if(e.isDirectory())await walk(abs,rel+'/');else if(e.name.endsWith('.js'))local[rel.slice(0,-3)]=await readFile(abs,'utf8');}}await walk('tgcloud');
const sources=published?live:local;
const ids=['fed','sec','bls','whitehouse','register','coindesk','bybit'];
if(published){
 if(!sources['tasks/newsTick']||!sources['endpoints/cryptoNews'])throw Error('News modules missing');
 const jobs=readTasksSummary(await getTasks(token)),job=jobs.schedules?.find(v=>v.name==='crypto-news-five-minutes');
 const paper=jobs.schedules?.find(v=>v.name==='crypto-paper-minute');
 if(!job?.enabled||job.paused||!paper?.enabled||paper.paused||jobs.inSync!==true)throw Error('News or paper background schedule not verified');
 console.log('Both server schedules enabled and in sync.');
}
const name='tasks/newsProbe';
const source=published?`import {kv,fetch} from 'sdk';import {updateSource} from '../lib/news_fetch.js';export default async function(input){return await updateSource(input.id,kv,fetch);}`:
 `import {fetch} from 'sdk';import {collectSource} from '../lib/news_fetch.js';export default async function(input){try{const rows=await collectSource(input.id,fetch);return {ok:true,count:rows.length};}catch(e){return {ok:false,error:String(e.message).slice(0,100)};}}`;
let successes=[];
for(const id of ids){
 let result=null,reason='Runtime error';
 for(let i=0;i<2;i++){
  try{const r=await runFunction(token,name,{...sources,[name]:source},{id},{});result=r?.result;reason=result?.error||'No result';if(result?.ok&&Number.isInteger(result.count)&&result.count>0)break;}catch(e){reason=Number.isInteger(e?.status)?'Runtime HTTP '+e.status:'Runtime error';}
 }
 if(result?.ok&&result?.count>0){successes.push(id);console.log(id+': LIVE '+result.count+' dated publisher links '+(published?'stored':'parsed')+'.');}
 else console.warn(id+': NOT CONFIRMED ('+String(reason).replace(/[^\p{L}\p{N} .:_-]/gu,' ').slice(0,120)+').');
}
if(!successes.some(id=>['fed','bls','sec'].includes(id))||!successes.some(id=>['bybit','coindesk'].includes(id))||successes.length<2)throw Error('Required independent macro and crypto news sources not verified');
if(!successes.some(id=>['whitehouse','register'].includes(id)))console.warn('US presidential source unavailable at this check; UI reports missing coverage.');
const q='tasks/newsReactionProbe',smoke=await runFunction(token,q,{...sources,[q]:`import {fetch} from 'sdk';import {getReactions} from '../lib/news_fetch.js';export default async function(){try{const x=await getReactions(fetch);return {ok:x.rows.length===180};}catch(e){return {ok:false};}}`},{},{});
if(smoke?.result?.ok!==true)throw Error('News reaction historical market source failed');
console.log('Real 180 closed BTC/USDT minute candles verified for reaction tracking.');
if(published){
 const q='tasks/newsReadProbe',x=await runFunction(token,q,{...sources,[q]:`import {kv} from 'sdk';import {readNews} from '../lib/news_fetch.js';export default async function(){const s=await readNews(kv);return {count:s.events.length,available:s.sources.filter(x=>x.available).map(x=>x.id)};}`},{},{});
 if(!(x?.result?.count>0)||!Array.isArray(x.result.available)||!x.result.available.length)throw Error('Persistent live feed read not confirmed');
 console.log('Persistent feed verified: '+x.result.count+' displayed events; '+x.result.available.length+' available sources.');
}
