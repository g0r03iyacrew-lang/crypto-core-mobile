import {owner,get} from '../lib/db-state.js';
import {overview} from '../lib/state.js';
export default async function (input,ctx){const row=await get(await owner(ctx));return row?{exists:true,...overview(row.state)}:{exists:false};}
