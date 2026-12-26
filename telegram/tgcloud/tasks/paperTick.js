import {tasks,cache} from 'sdk';
import tick from '../lib/paper_runner.js';
// Avoid double-processing scheduler retries. A delayed wake is still serviced.
// Wait for the exchange to finalize a five-minute bar at the window boundary.
export default async function(){
 const now=Date.now(),slot=Math.floor(now/60000);
 try{if(!await cache.add('cc54:dispatch:'+slot,1,{ttl:90}))return {status:'duplicate'};}catch{}
 if(now%300000<5000){
  try{await tasks.enqueue('asymmetricTick',{}, {delay:Math.ceil((6000-now%60000)/1000)});return {status:'queued'};}catch{}
 }
 return tick();
}
