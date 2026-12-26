import {kv,fetch,EndpointError} from 'sdk';
import {owner,get} from '../lib/db-state.js';
import {labKey,labView,setLab,controlSeries} from '../lib/asymmetric_runner.js';
import {readLab} from '../lib/asymmetric_paper.js';
import {pendingExits} from '../lib/legacy_exits.js';

export default async function(input,ctx){
 const id=await owner(ctx),row=await get(id);
 if(!row)return {exists:false};
 const p=row.state.portfolio,source=p.market.source,action=input?.action??'read';
 if(['seriesOpen','seriesClose','seriesPause','seriesResume'].includes(action)){
  try{
   const result=await controlSeries(id,source,input,{store:kv,fetcher:fetch,inherit:!!p.training?.enabled});
   return {exists:true,...result,legacyOpen:pendingExits(p),oldAccount:row.state.version===1};
  }catch(e){
   const msg=String(e?.message||'');
   throw new EndpointError(/^[А-ЯЁ]/.test(msg)?msg.slice(0,120):'Не удалось изменить серию. Обновите историю.');
  }
 }
 if(!['read','start','pause'].includes(action))throw new EndpointError('Неизвестная команда лаборатории');
 const now=Date.now();
 const lab=action==='read'?labView(id,source,readLab(await kv.get(labKey(id,source)),!!p.training?.enabled),now)
  :await setLab(kv,id,source,action==='start',now);
 return {exists:true,...lab,legacyOpen:pendingExits(p),oldAccount:row.state.version===1};
}
