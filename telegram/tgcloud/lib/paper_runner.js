import {kv,fetch} from 'sdk';
import {effectiveOwner} from './owner_link.js';
import {get,save} from './db-state.js';
import {observeAsymmetric} from './asymmetric_runner.js';
import {finishLegacy} from './legacy_exits.js';
export default async function(){
 const id=await effectiveOwner(),row=id?await get(id):null;
 if(!row)return {status:'locked'};
 const p=row.state.portfolio;
 const r=await observeAsymmetric(id,p.market.source,{store:kv,fetcher:fetch,inherit:!!p.training?.enabled});
 try{await finishLegacy(row,fetch,save);}catch{return {...r,legacy:'retry'};}
 return r;
}
