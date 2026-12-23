import {owner,get} from '../lib/db-state.js';
import {forecasts} from '../lib/forecast_store.js';
export default async function(input,ctx){const id=await owner(ctx),row=await get(id);if(!row)return{exists:false};const p=row.state.portfolio;return{exists:true,...await forecasts(id,p.market,!!p.training?.enabled)};}
