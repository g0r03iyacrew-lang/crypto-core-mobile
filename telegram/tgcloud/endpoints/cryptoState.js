import {cache} from 'sdk';
import {owner,get} from '../lib/db-state.js';
import {overview} from '../lib/state.js';
import {warmKey} from '../lib/training_schedule.js';
export default async function (input,ctx){const row=await get(await owner(ctx));if(!row)return{exists:false};const r=overview(row.state);let warm=null;try{warm=await cache.get(warmKey(r.market));}catch{}return{exists:true,...r,warm};}
