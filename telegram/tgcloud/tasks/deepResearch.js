import {currentRow} from '../lib/paper_runner.js';
import {researchCycle} from '../lib/evidence_store.js';
export default async function(){const row=await currentRow();return row?await researchCycle(row.userId,row.state):{status:'idle'};}
