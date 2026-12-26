import {tasks,cache} from 'sdk';
import tick from '../lib/paper_runner.js';
export default async function(){
 const slot=Math.floor(Date.now()/60000);
 try{if(!await cache.add('cc54:dispatch:'+slot,1,{ttl:90}))return {status:'duplicate'};}catch{}
 return tick(delay=>tasks.enqueue('asymmetricTick',{}, {delay}));
}
