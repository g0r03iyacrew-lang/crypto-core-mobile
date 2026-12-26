import {kv,EndpointError} from 'sdk';
import {owner,get} from '../lib/db-state.js';
import {labKey,labView,setLab} from '../lib/asymmetric_runner.js';
import {readLab} from '../lib/asymmetric_paper.js';
export default async function(input,ctx){
 const id=await owner(ctx),row=await get(id);
 if(!row)return {exists:false};
 const p=row.state.portfolio,{source,symbol}=p.market,action=input?.action??'read';
 if(!['read','start','pause'].includes(action))throw new EndpointError('Неизвестная команда лаборатории');
 const now=Date.now();
 const lab=action==='read'?labView(id,source,readLab(await kv.get(labKey(id,source)),!!p.training.enabled),now)
  :await setLab(kv,id,source,action==='start',now);
 let audit=null;
 try{
  const keys=['researchCycle','forecastCycle'].map(name=>'cc45:audit:'+id+':'+source+':'+symbol+':'+name);
  audit=await kv.getMany(keys);
 }catch{}
 return {exists:true,...lab,audit,training:!!p.training.enabled};
}
