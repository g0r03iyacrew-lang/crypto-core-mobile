import {observe,currentRow} from '../lib/paper_runner.js';
import {observeAsymmetric} from '../lib/asymmetric_runner.js';
import {active} from '../lib/state.js';
export default async function(){
 const result=await observe();
 let asymmetric={status:'idle'};
 try{
  const row=await currentRow();
  if(row&&active(row.state)&&row.state.portfolio.training?.enabled)
   asymmetric=await observeAsymmetric(row.userId,row.state.portfolio.market.source);
 }catch(e){asymmetric={status:'error',problem:String(e.message).slice(0,120)};}
 return {...result,asymmetric};
}
