import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {labKey,observeAsymmetric,setLab,labView} from '../tgcloud/lib/asymmetric_runner.js';
import {labSchedule} from '../tgcloud/lib/time_distribution.js';
import {readLab} from '../tgcloud/lib/asymmetric_paper.js';
const id=11,source='global',key=labKey(id,source);
const slots=labSchedule(id,Date.UTC(2026,11,26));
let t=slots[0].at+12000,storeValue=null,mode='normal',price=100,requests=0;
const store={
 get:async k=>{assert.equal(k,key);return structuredClone(storeValue);},
 compareAndSwap:async(k,prior,next)=>{
  assert.equal(k,key);assert.ok(Buffer.byteLength(JSON.stringify(next))<=56000);
  const ok=JSON.stringify(prior)===JSON.stringify(storeValue);
  if(ok)storeValue=structuredClone(next);
  return{ok};
 }
};
const fetcher=async (url,options)=>{
 requests++;assert.equal(options.method,'GET');
 const u=new URL(url),q=u.searchParams,symbol=q.get('symbol');
 assert.ok(['api.bybit.com','data-api.binance.vision'].includes(u.hostname));
 let result;
 if(u.pathname.endsWith('/time'))result={timeSecond:String(Math.floor(t/1000))};
 else if(u.pathname.endsWith('/kline')){
  const end=Number(q.get('end'))+1;assert.equal(end%300000,0);assert.ok(end<=t);assert.equal(q.get('limit'),'49');
  const list=Array.from({length:49},(_,i)=>{
   const c=100+.01*Math.sin(i);
   return [end-(49-i)*300000,c,101,i===48?97:99,c,i===48?3:1];
  });
  if(mode==='gap')list.pop();
  result={symbol,list:list.reverse()};
 }else{
  assert.ok(u.pathname.endsWith('/orderbook'));
  if(mode==='offline')throw Error('down');
  if(mode==='pause'){mode='normal';await setLab(store,id,source,false,t);}
  result={s:symbol,b:[[price,4]],a:[[mode==='crossed'?price-.1:price+.02,4]],ts:mode==='stale'?t-20000:t};
 }
 return {ok:true,json:async()=>({retCode:0,result})};
};
const tick=()=>observeAsymmetric(id,source,{store,fetcher,now:()=>t});
await tick();assert.equal(requests,0);
await setLab(store,id,source,true,t);
for(const m of ['stale','crossed','gap','offline']){
 mode=m;assert.equal((await tick()).status,'partial');assert.equal(storeValue.lastSlot,null);
}
mode='normal';
const outcomes=await Promise.all([tick(),tick()]);
assert.deepEqual(outcomes.map(x=>x.status).sort(),['conflict','recorded']);
assert.equal(storeValue.observations.length,1);assert.equal(storeValue.accounts.sweep.positions.length,1);
assert.equal(storeValue.accounts.hybrid.cash,980);
await tick();assert.equal(storeValue.observations.length,1);
t+=60000;mode='offline';await tick();
assert.equal(labView(id,source,storeValue,t).accounts.sweep.equity,null);
mode='normal';price=105;await setLab(store,id,source,false,t);await tick();
assert.equal(storeValue.accounts.sweep.closed,1);
assert.equal(storeValue.accounts.sweep.trades[0].reason,'take');
const count=requests;t=slots[1].at+10000;await tick();assert.equal(requests,count);
price=100;await setLab(store,id,source,true,t);mode='pause';
assert.equal((await tick()).status,'conflict');assert.equal(storeValue.enabled,false);
assert.equal(storeValue.observations.length,1);
t=slots[1].at+60000;await setLab(store,id,source,true,t);await tick();assert.equal(storeValue.observations.length,1);
t=slots[2].at+10000;await tick();t=slots[3].at+10000;await tick();
assert.equal(storeValue.observations.at(-1).decisions.sweep,'correlated');
assert.equal(storeValue.accounts.sweep.positions.length,1);
assert.equal(labView(id,source,readLab(storeValue),t).next.id,slots[4].id);
for(let i=1;i<=35;i++){
 for(const slot of labSchedule(id,slots[0].at+i*86400000)){
  t=slot.at+12000;price=100;await tick();t+=60000;price=106;await tick();
 }
}
assert.ok(storeValue.accounts.random.closed>=175);
assert.ok(storeValue.accounts.sweep.closed>=350);
assert.ok(storeValue.accounts.sweep.trades.length<=20&&storeValue.observations.length<=20);
assert.equal(storeValue.accounts.sweep.closed,storeValue.accounts.hybrid.closed);
assert.ok(!JSON.stringify(labView(id,source,storeValue,t)).includes(key));
const html=await readFile('dist/index.html','utf8'),js=await readFile('dist/asymmetric-ui.js','utf8');
assert.ok(html.includes('id="asymmetricLab"')&&html.includes('asymmetric-ui.css'));
assert.ok(js.includes("'cryptoLab'")&&!js.includes('innerHTML'));
console.log('PASS 35 simulated days, duplicate delivery, pause race, missing/stale/crossed data, exit after pause, correlation, journal size and UI wiring.');
