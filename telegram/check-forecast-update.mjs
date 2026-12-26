import {verifyLab} from './check-lab-update.mjs';
import {getFiles,runFunction} from './node_modules/@tgcloud/cli/src/api/endpoints.js';
import {readFile,readdir} from 'node:fs/promises';
import path from 'node:path';
const token=process.env.TGCLOUD_TOKEN||'',published=process.env.CHECK_PUBLISHED==='1';
if(!/^app8681209681:[A-Za-z0-9_-]+$/.test(token))throw Error('Incorrect app target');
const raw=(await getFiles(token)).canonical_modules,remote=Object.fromEntries(Object.entries(raw).map(([k,v])=>[k.replace(/\.js$/,''),v])),local={};
async function walk(dir,prefix=''){for(const e of await readdir(dir,{withFileTypes:true})){const rel=prefix+e.name,abs=path.join(dir,e.name);if(e.isDirectory())await walk(abs,rel+'/');else if(e.name.endsWith('.js'))local[rel.slice(0,-3)]=await readFile(abs,'utf8');}}await walk('tgcloud');
const sources=published?remote:local;
for(const n of ['tasks/forecastTick','lib/forecast_core','lib/forecast_store','endpoints/cryptoForecast'])if(!sources[n])throw Error('Forecast module absent');
const name='tasks/forecastSmoke';
const code=`import {fetch,cache} from 'sdk';import {market} from '../lib/public-market.js';import {collect} from '../lib/history.js';import {Strategy40 as S} from '../lib/strategy.js';import {trainProfile,features,predict,HORIZONS} from '../lib/forecast_core.js';import {effectiveOwner} from '../lib/owner_link.js';import {get} from '../lib/db-state.js';import {forecasts} from '../lib/forecast_store.js';
export default async function(){
 const id=await effectiveOwner(),row=id?await get(id):null,m=row?.state?.portfolio?.market||{source:'global',symbol:'BTCUSDT'};
 const api=market(m,fetch),clock=await api.time(),p={...S.byId('scalp'),count:900},anchor=Math.floor((clock-5000)/(300*p.step))*300*p.step;
 const prefix='cc44qa:'+Math.floor(Date.now()/1000)+':',testCache={getMany:keys=>cache.getMany(keys.map(k=>prefix+k)),set:(k,v,o)=>cache.set(prefix+k,v,{ttl:90})};
 const past=await collect(api,testCache,m,p,anchor,1,{batch:3});if(!past.history)throw Error('No complete data');
 const r=trainProfile(past.history.rows,p),ok=HORIZONS.scalp.every(h=>{const x=r.models[h.id];if(!x.model||x.trainLastLabel>=x.cutoff||!x.hold?.n)return false;const v=predict(x.model,x.which,features(past.history.rows,899,h).keys,x.baseKind);return Math.abs(v.p.reduce((s,v)=>s+v,0)-1)<1e-10;});
 const s=row?await forecasts(id,m,!!row.state.portfolio.training.enabled):null;
 return{ok,enabled:!!s?.enabled,status:s?.profiles.map(x=>({id:x.id,current:x.current,n:x.live.n,issued:!!x.forecast,controlN:x.training?.hold?.n||0,passed:!!x.training?.passed}))||[]};
}`;
async function smoke(){let result;for(let i=0;i<2;i++){try{result=(await runFunction(token,name,{...sources,[name]:code},{},{}))?.result;if(result?.ok)break;}catch{}}if(!result?.ok)throw Error('Live causal forecast model not verified');return result;}
const result=await smoke();
console.log('LIVE forecast engine: 900 real closed candles, two horizons, chronological cutoff and normalized probabilities verified.');
console.log('Forecast status (before initial cycle): '+JSON.stringify(result));
if(published&&result.enabled){
 for(const profile of ['scalp','day','swing','position']){
  try{const x=(await runFunction(token,'tasks/forecastTick',sources,{profile},{}))?.result;console.log('Initial forecast cycle: '+JSON.stringify(x||{status:'not observed',profile}));}catch{console.warn('Initial forecast cycle not confirmed: '+profile);}
 }
 const after=await smoke();console.log('Forecast status (after initial cycles): '+JSON.stringify(after));
}
await verifyLab({token,sources,published,runFunction});
