import {currentRow} from '../lib/paper_runner.js';
import {forecastCycle} from '../lib/forecast_store.js';
export default async function(input={}){const row=await currentRow();return row?await forecastCycle(row.userId,row.state,input.profile||null):{status:'idle'};}
