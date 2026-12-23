import {tasks,cache} from 'sdk';
import {effectiveOwner} from '../lib/owner_link.js';
import {currentRow,warm,observe} from '../lib/paper_runner.js';
import {profiles,active} from '../lib/state.js';
import {anchorAt,needsReport,delayForObservation} from '../lib/training_schedule.js';
// Preserve original minute schedule. A short delay aligns minute signals after
// candle close; the heavy history task runs separately and cannot overwrite balances.
export default async function(){
 if(!await effectiveOwner())return{status:'locked'};
 const row=await currentRow();if(!row||!active(row.state))return{status:'idle'};
 const now=Date.now(),slot=Math.floor(now/60000);
 try{if(!await cache.add('cc44-dispatch:'+slot,1,{ttl:150}))return{status:'already_dispatched'};}catch{}
 const prepare=profiles.some(p=>needsReport(row.state,p,anchorAt(p,now)));
 let deferred=false,queuedWarm=false;
 const delay=delayForObservation(now);
 if(delay>0){try{await tasks.enqueue('paperObserve',{}, {delay});deferred=true;}catch{}}
 if(prepare){try{await tasks.enqueue('historyWarm',{}, {delay:1});queuedWarm=true;}catch{}}
 // If the scheduler refuses a task, preserve monitoring rather than fake a result.
 if(row.state.portfolio.training.enabled){try{await tasks.enqueue('deepResearch',{}, {delay:15});}catch{}try{await tasks.enqueue('forecastTick',{}, {delay:Math.max(1,Math.ceil((22000-now%60000)/1000))});}catch{}}
 const observed=deferred?{status:'queued'}:await observe();
 if(prepare&&!queuedWarm){try{await warm();}catch{}}
 return{status:observed.status,warm:queuedWarm,delay:deferred?delay:0};
}
