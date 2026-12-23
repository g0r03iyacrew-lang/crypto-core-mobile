import {EndpointError} from 'sdk';
import {owner,get} from '../lib/db-state.js';
export default async function(input,ctx){const row=await get(await owner(ctx));if(!row)throw new EndpointError('Нет серверного счёта');return{exported:Date.now(),...row.state.portfolio};}
