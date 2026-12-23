import {kv,cache,EndpointError} from 'sdk';
import {OWNER_ID} from './owner_generated.js';
import {PAIR_HASH,PAIR_EXPIRES_AT} from './pairing_config.js';
import {effectiveOwnerOf,bindOwnerOf,validId} from './pairing_core.js';
export async function effectiveOwner(){return effectiveOwnerOf(kv,OWNER_ID);}
export async function linkOwner(uid,code){
 if(!validId(uid))throw new EndpointError('Откройте CRYPTO CORE из Telegram.');
 const current=await effectiveOwner();if(current)return current===uid?'already':'occupied';
 const minute=Math.floor(Date.now()/600000);const n=await cache.incr('cc-pair-attempt:'+uid+':'+minute,1,{ttl:660});if(n>5)throw new EndpointError('Слишком много попыток. Повторите через 10 минут.');
 return bindOwnerOf(kv,{fixed:OWNER_ID,uid,code,hash:PAIR_HASH,expires:PAIR_EXPIRES_AT});
}
