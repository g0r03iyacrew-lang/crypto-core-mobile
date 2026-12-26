import {kv,EndpointError} from 'sdk';
import {owner,get} from '../lib/db-state.js';
import {labKey} from '../lib/asymmetric_runner.js';
import {readLab} from '../lib/asymmetric_paper.js';
import {history} from '../lib/journal.js';

export default async function(input,ctx){
 const id=await owner(ctx),row=await get(id);
 if(!row)throw new EndpointError('Создайте счёт лаборатории');
 const source=row.state.portfolio.market.source,key=labKey(id,source);
 const s=readLab(await kv.get(key));
 try{return {source,...await history(kv,key,s,input||{})};}
 catch{throw new EndpointError('Не удалось прочитать страницу. Обновите журнал и повторите.');}
}
