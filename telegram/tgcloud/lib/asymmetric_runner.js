import {kv,fetch} from 'sdk';
import {market} from './public-market.js';
import {dailySchedule,dueSlots,allocateSlots} from './time_distribution.js';
import {liquiditySnapshot} from './liquidity_intelligence.js';
const universe='BTC ETH SOL XRP BNB DOGE ADA AVAX LINK LTC'.split(' ').map(x=>x+'USDT');
export async function observeAsymmetric(id,source,now=Date.now()){
 const day=new Date(now).toISOString().slice(0,10);
 const slots=allocateSlots(dailySchedule(day,id),universe);
 const slot=dueSlots(slots,now)[0];if(!slot)return {status:'waiting'};
 const key='cc53:observation:'+id+':'+source+':'+slot.id;
 const prior=await kv.get(key);if(prior!=null)return {status:'recorded'};
 const api=market({source,symbol:slot.symbol},fetch);
 const clock=await api.time();
 if(clock<slot.at||clock>=slot.at+60000)return {status:'outside_window'};
 const step=300000,end=Math.floor(clock/step)*step;
 const rows=await api.candles({minutes:5,step},end-49*step,end);
 const book=await api.depth(),at=Date.now();
 if(at>=slot.at+60000||at-book.received>10000||Math.abs(at-book.ts)>10000)return {status:'stale'};
 const candles=rows.map(r=>({high:r[2],low:r[3],close:r[4],volume:r[5]}));
 const observation=liquiditySnapshot(candles,book);
 const result={slot,source,at,anchor:end,observation,mode:'observation_only'};
 const saved=await kv.compareAndSwap(key,prior,result);
 return {status:saved.ok?'recorded':'conflict',slot:slot.id};
}
