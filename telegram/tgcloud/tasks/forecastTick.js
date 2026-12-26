import {kv} from 'sdk';
import {audited} from '../lib/learning_audit.js';
import {currentRow} from '../lib/paper_runner.js';
import {forecastCycle} from '../lib/forecast_store.js';
export default async function(input={}){const row=await currentRow();return row?await audited(kv,'cc45:audit:'+row.userId+':'+row.state.portfolio.market.source+':'+row.state.portfolio.market.symbol+':forecastCycle',()=>forecastCycle(row.userId,row.state,input.profile||null)):{status:'idle'};}
