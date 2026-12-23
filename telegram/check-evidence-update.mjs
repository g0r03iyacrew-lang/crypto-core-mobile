import {getFiles,runFunction} from './node_modules/@tgcloud/cli/src/api/endpoints.js';
import {readFile,readdir} from 'node:fs/promises';
import path from 'node:path';
const token=process.env.TGCLOUD_TOKEN||'',published=process.env.CHECK_PUBLISHED==='1';
if(!/^app8681209681:[A-Za-z0-9_-]+$/.test(token))throw Error('Incorrect app target');
const raw=(await getFiles(token)).canonical_modules,remote=Object.fromEntries(Object.entries(raw).map(([k,v])=>[k.replace(/\.js$/,''),v])),local={};
async function walk(dir,prefix=''){for(const e of await readdir(dir,{withFileTypes:true})){const rel=prefix+e.name,abs=path.join(dir,e.name);if(e.isDirectory())await walk(abs,rel+'/');else if(e.name.endsWith('.js'))local[rel.slice(0,-3)]=await readFile(abs,'utf8');}}await walk('tgcloud');
const sources=published?remote:local;
for(const n of ['tasks/deepResearch','lib/evidence_core','lib/evidence_store','endpoints/cryptoState'])if(!sources[n])throw Error('Evidence module absent');
const name='tasks/evidenceSmoke';
const code=`import {fetch,cache} from 'sdk';import {market} from '../lib/public-market.js';import {collect} from '../lib/history.js';import {Strategy40 as S} from '../lib/strategy.js';import {historical} from '../lib/evidence_core.js';import {effectiveOwner} from '../lib/owner_link.js';import {get} from '../lib/db-state.js';import {evidenceOverview} from '../lib/evidence_store.js';
export default async function(){
 const id=await effectiveOwner(),row=id?await get(id):null,m=row?.state?.portfolio?.market||{source:'global',symbol:'BTCUSDT'};
 const api=market(m,fetch),clock=await api.time(),p={...S.byId('scalp'),count:900},anchor=Math.floor((clock-5000)/(300*p.step))*300*p.step;
 const prefix='cc43qa:'+Math.floor(Date.now()/1000)+':',testCache={getMany:keys=>cache.getMany(keys.map(k=>prefix+k)),set:(k,v,o)=>cache.set(prefix+k,v,{ttl:90})};
 const past=await collect(api,testCache,m,p,anchor,1,{batch:3});if(!past.history)throw Error('No complete data');
 const r=historical(past.history.rows,p,m),e=row?await evidenceOverview(id,m):[];
 return {ok:r.count===900&&r.rank.length===6&&r.rank.every(a=>a.folds.length===3&&a.folds.every(f=>f.end<=r.controlStart)),profiles:e.map(a=>({id:a.id,current:a.current,passed:a.report?.passed||false,observed:a.live?.observed||0,completed:a.live?.rules.reduce((s,x)=>s+x.n,0)||0})),enabled:!!row?.state?.portfolio?.training?.enabled};
}`;
let result;for(let i=0;i<2;i++){try{result=(await runFunction(token,name,{...sources,[name]:code},{},{}))?.result;if(result?.ok)break;}catch{}}
if(!result?.ok)throw Error('Live evidence calculation not verified');
console.log('LIVE independent validation: 900 real closed candles, six rules, three chronological folds, reserved control boundary verified.');
console.log('Evidence status: '+JSON.stringify({enabled:result.enabled,profiles:result.profiles}));
if(published&&result.enabled){
 try{const r=(await runFunction(token,'tasks/deepResearch',sources,{},{}))?.result;console.log('Immediate deep research task: '+JSON.stringify(r||{status:'not observed'}));}catch{console.warn('Immediate deep research not confirmed; scheduled task retries.');}
}
