// Named 5.3.3 components that may be retired. Never drop an unknown module,
// owner binding, user data, main schedule or database table.
const retired=new Set([
 'endpoints/cryptoForecast','endpoints/cryptoMarket','endpoints/cryptoNews','endpoints/cryptoState',
 'tasks/deepResearch','tasks/forecastTick','tasks/historyWarm','tasks/newsTick','tasks/paperObserve',
 'lib/evidence_core','lib/evidence_store','lib/forecast_core','lib/forecast_store','lib/history',
 'lib/learning_audit','lib/market_gateway','lib/news_core','lib/news_fetch','lib/training_schedule',
 'lib/research','lib/strategy','lib/portfolio'
]);
export function verifyPlan(remote,local,schedules,config,published){
 const required=['schema','handlers/message','lib/owner_generated','lib/owner_link','lib/db-state','endpoints/cryptoLab','tasks/paperTick'];
 if(required.some(k=>!remote[k]||!local[k]))throw Error('Essential cloud component missing');
 if(local.schema.trim()!==remote.schema.trim())throw Error('Unplanned database schema change');
 if(!config?.static?.source||config.static.source!=='dist')throw Error('Static site must be retained');
 const recurring=jobs=>jobs?.['crypto-paper-minute']?.task==='paperTick'&&jobs['crypto-paper-minute'].cron==='* * * * *';
 if(!recurring(schedules)||!recurring(config.schedules)||Object.keys(config.schedules).length!==1)throw Error('Unexpected scheduler configuration');
 for(const [id,job] of Object.entries(schedules)){
  if(id==='crypto-paper-minute')continue;
  if(published||id!=='crypto-news-five-minutes'||job.task!=='newsTick')throw Error('Unexpected scheduled task');
 }
 const drop=Object.keys(remote).filter(k=>!(k in local));
 if(drop.some(k=>!retired.has(k)))throw Error('Unrecognized cloud module deletion');
 if(Object.keys(local).some(k=>retired.has(k)))throw Error('Obsolete module in new build');
 if(published&&(drop.length||Object.keys(local).some(k=>!remote[k])))throw Error('Hosted module list differs from the lab build');
 return drop.length;
}
