// v4.5.0: observational metrics only; never change admission or balances.
export function record(previous, result, elapsedMs, now=Date.now()){
 const s={...(previous||{}),statuses:{...(previous?.statuses||{})}};
 const status=String(result?.status||'error');
 s.calls=(s.calls||0)+1;
 s.statuses[status]=(s.statuses[status]||0)+1;
 s.totalMs=(s.totalMs||0)+Math.max(0,elapsedMs);
 s.maxMs=Math.max(s.maxMs||0,elapsedMs);
 s.requests=(s.requests||0)+(Number.isFinite(result?.requests)?result.requests:0);
 s.requestSamples=(s.requestSamples||0)+Number(Number.isFinite(result?.requests));
 s.lastAt=now;
 s.lastStatus=status;
 return s;
}
export async function audited(kv,key,run){
 const start=Date.now();let result;
 try{result=await run();return result;}
 catch(e){result={status:'error'};throw e;}
 finally{
  const duration=Date.now()-start;
  try{
   for(let i=0;i<2;i++){
    const prior=await kv.get(key);
    const next=record(prior,result,duration);
    if((await kv.compareAndSwap(key,prior,next)).ok)break;
   }
  }catch{} // telemetry must not block existing logic
 }
}
export function candidateSummary(folds){
 const n=folds.reduce((a,f)=>a+f.n,0);
 return {n,edge:n?folds.reduce((a,f)=>a+f.n*f.edge,0)/n:null,stable:folds.every(f=>f.edge>0)};
}
