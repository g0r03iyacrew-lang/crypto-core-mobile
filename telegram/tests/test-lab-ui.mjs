// Chrome is preinstalled on the Ubuntu CI runner. No network assets or Telegram credentials.
import {createServer} from 'node:http';
import {execFile} from 'node:child_process';
import {promisify} from 'node:util';
import {mkdtemp,readFile,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {initialLab} from '../tgcloud/lib/asymmetric_paper.js';
import {beginSeries,updateSeries,seriesView} from '../tgcloud/lib/reversal.js';
import {labView} from '../tgcloud/lib/asymmetric_runner.js';
const chrome=process.env.CHROME_BIN||(process.env.GITHUB_ACTIONS==='true'?'google-chrome':null);
if(!chrome){console.log('Browser QA requires CHROME_BIN locally. Mandatory on GitHub Actions.');process.exit(0);}
const s=initialLab();s.lastAttempt=Date.now();
const ts=Date.now(),book={symbol:'BTCUSDT',ask:100.01,bid:99.99,bids:[[99.99,10]],asks:[[100.01,10]],ts};
const trial=beginSeries(null,{side:'long',symbol:'BTCUSDT',leverage:10},book,ts);
const finished=updateSeries(trial.state,{...book,ts:ts+1},ts+1,true);
const sdk=`const seriesRows=${JSON.stringify([...finished.events,...trial.events].map((e,i)=>({...e,seq:2-i})))};
const sample=${JSON.stringify({exists:true,...labView(11,'global',s,s.lastAttempt)})};
window.Telegram={WebApp:{ready(){},expand(){},initData:'test',Serverless:{
 call(name,input,cb){
  if(name==='cryptoHistory'){
   if(input.strategy==='series')return cb(null,{rows:seriesRows,next:null,total:2});
   const entry={kind:'entry',seq:7,at:sample.at,strategy:'random',symbol:'BTCUSDT',entry:80000,qty:.00024,fees:.02,cost:20};
   const exit={...entry,kind:'exit',seq:8,opened:entry.at-1200000,exit:83300,pnl:.72,reason:'take'};
   const rows=(input.before?[entry]:[exit]).filter(e=>(input.kind==='all'||e.kind===input.kind)&&(!input.strategy||input.strategy===e.strategy));
   return cb(null,{rows,next:input.before?null:8,total:8});
  }
  if(name!=='cryptoLab')return cb({message:'Offline test'});
  if(window.offline)return cb({message:'Offline'});
  if(input.action==='seriesOpen'){
   if(input.symbol!=='BTCUSDT'||input.side!=='long'||input.leverage!==10)return cb({message:'unexpected input'});
   sample.series=${JSON.stringify(seriesView(trial.state,ts))};
  }
  if(input.action==='seriesPause')sample.series.paused=true;
  if(input.action==='seriesResume')sample.series.paused=false;
  if(input.action==='seriesClose')sample.series=${JSON.stringify(seriesView(finished.state,ts+1))};
  if(input.action==='start')sample.enabled=true;
  if(input.action==='pause')sample.enabled=false;
  cb(null,structuredClone(sample));
 }
}}};`;
const widths=[320,390,1280];
const frame=w=>`<iframe src="/index.html" width="${w}" height="844"></iframe>`;
async function verify(){
 let stage='load';
 try{
  for(const frame of document.querySelectorAll('iframe')){
   const d=frame.contentDocument,w=frame.contentWindow;
   const check=(name,ok)=>{stage=frame.width+'-'+name;document.title=stage;if(!ok)throw Error(stage);};
   const get=q=>d.querySelector(q);
   const click=async q=>{get(q).click();await new Promise(r=>setTimeout(r,20));};
   await click('nav [data-nav="asymmetricLab"]');
   check('accounts',d.querySelectorAll('#alReport .al-account').length===5&&get('#asymmetricLab').offsetWidth>0);
   check('paused',get('#alState').textContent==='Пауза');
   await click('#alToggle');
   check('start',get('#alState').textContent==='В работе');
   await click('[data-fold="schedule"] summary');
   check('schedule',d.querySelectorAll('[data-fold="schedule"] .line').length===10);
   await click('.al-account summary');await click('#alRefresh');
   check('refresh',get('.al-account[open]'));
   d.querySelectorAll('#alReport details').forEach(e=>e.open=true);
   const e=get('#asymmetricLab');
   check('layout',e.scrollWidth<=e.clientWidth+1&&e.getBoundingClientRect().right<=w.innerWidth+1);
   await click('#alToggle');
   check('pause',get('#alState').textContent==='Пауза');
   await click('.al-account .quiet');
   check('history-link',!get('#tradeHistory').hidden&&get('#strategy').value==='random');
   await click('#events summary');
   check('exit',get('#events').textContent.includes('Цель')&&get('#events').textContent.includes('Количество'));
   check('history-layout',get('#tradeHistory').scrollWidth<=w.innerWidth);
   await click('#more');check('pagination',d.querySelectorAll('#events details').length===2);
   // Observe actual export bytes synchronously so headless virtual time never
   // outruns a pending asynchronous Blob read on another thread.
   w.File=class extends w.File{constructor(parts,...args){super(parts,...args);this.raw=parts.join('');}};
   w.URL.createObjectURL=file=>{w.csvFile=file;return 'blob:test';};
   w.HTMLAnchorElement.prototype.click=()=>{};
   await click('#export');
   const csv=w.csvFile.raw;
   check('export',csv.includes('Вход')&&csv.includes('Выход')&&csv.split('\r\n').length===3);
   get('#kind').value='exit';get('#kind').onchange();await new Promise(r=>setTimeout(r,20));
   check('filter',d.querySelectorAll('#events details').length===1);
   await click('nav [data-nav="rules"]');check('rules',!get('#rules').hidden);
   await click('nav [data-nav="asymmetricLab"]');
   await click('#seriesPanel summary');
   check('series-config',get('#seriesLeverage').value==='10'&&get('#seriesPreview').textContent.includes('SHORT 40'));
   check('series-layout',get('#seriesPanel').scrollWidth<=get('#seriesPanel').clientWidth+1);
   await click('#seriesOpen');
   check('series-live',!get('#seriesLive').hidden&&get('#seriesPositions').textContent.includes('LONG'));
   check('series-target',get('#seriesBalances').textContent.includes('Цель одной позиции')&&get('#seriesPositions').textContent.includes('убыток 10 USDT'));
   check('live-layout',get('#seriesPanel').scrollWidth<=get('#seriesPanel').clientWidth+1);
   await click('#seriesPause');check('series-pause',get('#seriesPause').textContent.includes('Возобновить'));
   await click('#seriesPause');check('series-resume',get('#seriesPause').textContent.includes('Остановить'));
   await click('#seriesClose');check('series-close',get('#seriesLive').hidden&&get('#seriesBalances').textContent.includes('Последняя серия'));
   await click('#seriesHistory');await click('#events summary');
   check('series-history',get('#events').textContent.includes('Вся серия')&&get('#strategy').value==='series');
   await click('#export');
   const seriesCsv=w.csvFile.raw;
   check('series-csv',seriesCsv.includes('Переворот')&&seriesCsv.includes('long')&&seriesCsv.includes('Итог серии')&&seriesCsv.includes('Цель одной позиции')&&seriesCsv.includes('Закрыто вручную'));
   await click('nav [data-nav="asymmetricLab"]');
   w.offline=true;await click('#alRefresh');check('offline',get('#alToggle').hidden);
   w.offline=false;await click('#alRefresh');check('recovery',get('#alState').textContent==='Пауза');
  }
  document.body.textContent='LAB-PASS';
 }catch{document.body.textContent='LAB-FAIL-'+stage;}
}
const harness='<!doctype html><body>'+widths.map(frame).join('')+'<script>window.onload='+verify.toString()+'</script></body>';
const server=createServer(async(req,res)=>{
 const path=req.url.split('?')[0];
 try{
  if(path==='/')return res.writeHead(200,{'Content-Type':'text/html;charset=utf-8'}).end(harness);
  if(!/^\/[\w.-]+\.(js|css|html|png|webmanifest)$/.test(path))throw Error();
  const data=path==='/fixture.js'?sdk:await readFile('dist'+path);
  const type={html:'text/html',css:'text/css',js:'text/javascript',png:'image/png',webmanifest:'application/json'}[path.split('.').pop()];
  res.writeHead(200,{'Content-Type':type+';charset=utf-8'}).end(path==='/index.html'?String(data).replace('https://telegram.org/js/telegram-web-app.js','fixture.js'):data);
 }catch{res.writeHead(404).end();}
});
const home=await mkdtemp(join(tmpdir(),'cc-lab-ui-'));
await new Promise(r=>server.listen(0,'127.0.0.1',r));
try{
 const {stdout}=await promisify(execFile)(chrome,['--headless','--disable-gpu','--disable-dev-shm-usage','--no-first-run','--disable-background-networking',
  '--user-data-dir='+home,'--virtual-time-budget=12000','--dump-dom','http://127.0.0.1:'+server.address().port+'/'],
  {timeout:30000,env:{PATH:process.env.PATH,HOME:home,LANG:'C.UTF-8'}});
 if(!stdout.includes('<body>LAB-PASS</body>'))throw Error(stdout.match(/<body>(LAB-FAIL-[\w-]+)/)?.[1]||'Chrome did not finish after '+stdout.match(/<title>([\w-]+)/)?.[1]);
 console.log('PASS Chrome 320/390/1280, navigation, 5 accounts, start, 10 slots, refresh, layout, pause, journal, filters, pagination, CSV export, reversal setup, pause, resume, series close and history, failure and recovery.');
}finally{server.closeAllConnections();server.close();await rm(home,{recursive:true,force:true,maxRetries:3});}
