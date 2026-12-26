import {kv,fetch} from 'sdk';
import {currentRow} from '../lib/paper_runner.js';
import {observeAsymmetric} from '../lib/asymmetric_runner.js';
export default async function(){
 const row=await currentRow();
 if(!row)return {status:'idle'};
 const p=row.state.portfolio;
 return observeAsymmetric(row.userId,p.market.source,{store:kv,fetcher:fetch,inherit:!!p.training.enabled});
}
