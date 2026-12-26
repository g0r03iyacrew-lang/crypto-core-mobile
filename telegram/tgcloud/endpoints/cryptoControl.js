import {EndpointError} from 'sdk';
import {owner,get,create} from '../lib/db-state.js';
import {fresh} from '../lib/state.js';
import {SOURCES} from '../lib/public-market.js';
export default async function(input,ctx){
 const id=await owner(ctx);
 if(input?.action!=='create'||!Object.hasOwn(SOURCES,input?.source))throw new EndpointError('Выберите источник для лаборатории');
 if(await get(id))throw new EndpointError('Счёт уже создан. Обновите лабораторию.');
 await create(id,fresh({source:input.source}));
 return {exists:true};
}
