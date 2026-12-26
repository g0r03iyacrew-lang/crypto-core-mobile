import {kv} from 'sdk';
import {audited} from '../lib/learning_audit.js';
import {currentRow} from '../lib/paper_runner.js';
import {researchCycle} from '../lib/evidence_store.js';
export default async function(){const row=await currentRow();return row?await audited(kv,'cc45:audit:'+row.userId+':'+row.state.portfolio.market.source+':'+row.state.portfolio.market.symbol+':researchCycle',()=>researchCycle(row.userId,row.state)):{status:'idle'};}
