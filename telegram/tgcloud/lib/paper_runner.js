import {cache,kv,fetch} from 'sdk';
import {effectiveOwner} from './owner_link.js';
import {get,save} from './db-state.js';
import {observeAsymmetric} from './asymmetric_runner.js';
import {finishLegacy,pendingExits} from './legacy_exits.js';

export default async function tick(defer){
 const id=await effectiveOwner();
 if(!id)return {status:'locked'};
 // The venue cannot change after setup. Never cache access, movements or balances.
 const key='cc54:venue:'+id;
 let settings,row;
 try{settings=await cache.get(key);}catch{}
 if(!settings){
  row=await get(id);
  if(!row)return {status:'locked'};
  const p=row.state.portfolio;
  settings={source:p.market.source,inherit:!!p.training?.enabled};
  if(!pendingExits(p))try{await cache.set(key,settings,{ttl:600});}catch{}
 }
 const result=await observeAsymmetric(id,settings.source,{store:kv,fetcher:fetch,inherit:settings.inherit,defer});
 if(row)try{await finishLegacy(row,fetch,save);}catch{return {...result,legacy:'retry'};}
 return result;
}
