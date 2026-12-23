import {EndpointError} from 'sdk';
import {owner,get,create,save} from '../lib/db-state.js';
import {fresh,migrate,control,overview} from '../lib/state.js';
export default async function(input,ctx){const id=await owner(ctx);if(!input||typeof input.action!=='string')throw new EndpointError('Неверная команда');const row=await get(id);try{
 if(input.action==='create'||input.action==='import'){if(row)throw Error('Серверный счёт уже есть');const s=input.action==='create'?fresh(input.market):migrate(input.portfolio);await create(id,s);return{exists:true,...overview(s)};}
 if(!row)throw Error('Сначала создайте или перенесите счёт');const s=control(row.state,input.action);if(!await save(row,s))throw Error('Счёт изменился, обновите и повторите');return{exists:true,...overview(s)};
 }catch(e){if(e instanceof EndpointError)throw e;throw new EndpointError(String(e.message).slice(0,180));}}
