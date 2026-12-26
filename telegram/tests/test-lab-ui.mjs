// Chrome is preinstalled on the Ubuntu CI runner. No network assets or Telegram credentials.
import {createServer} from 'node:http';
import {execFile} from 'node:child_process';
import {promisify} from 'node:util';
import {mkdtemp,readFile,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {initialLab} from '../tgcloud/lib/asymmetric_paper.js';
import {labView} from '../tgcloud/lib/asymmetric_runner.js';
const chrome=process.env.CHROME_BIN||(process.env.GITHUB_ACTIONS==='true'?'google-chrome':null);
if(!chrome){console.log('Browser QA requires CHROME_BIN locally. Mandatory on GitHub Actions.');process.exit(0);}
const s=initialLab();s.lastAttempt=Date.now();
const sdk=`const sample=${JSON.stringify({exists:true,...labView(11,'global',s,s.lastAttempt)})};
window.Telegram={WebApp:{ready(){},expand(){},initData:'test',Serverless:{
 call(name,input,cb){
  if(name!=='cryptoLab')return cb({message:'Offline test'});
  if(window.offline)return cb({message:'Offline'});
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
   const check=(name,ok)=>{stage=frame.width+'-'+name;if(!ok)throw Error(stage);};
   const get=q=>d.querySelector(q);
   const click=async q=>{get(q).click();await new Promise(r=>setTimeout(r,20));};
   await click('nav [data-nav="lab"]');
   check('accounts',d.querySelectorAll('#alReport .al-account').length===5&&get('#asymmetricLab').offsetWidth>0);
   check('paused',get('#alState').textContent==='Пауза');
   await click('#alToggle');
   check('start',get('#alState').textContent==='Входы включены');
   await click('[data-fold="schedule"] summary');
   check('schedule',d.querySelectorAll('[data-fold="schedule"] .al-row').length===10);
   await click('.al-account summary');await click('#alRefresh');
   check('refresh',get('.al-account[open]'));
   d.querySelectorAll('#alReport details').forEach(e=>e.open=true);
   const e=get('#asymmetricLab');
   check('layout',e.scrollWidth<=e.clientWidth+1&&e.getBoundingClientRect().right<=w.innerWidth+1);
   await click('#alToggle');
   check('pause',get('#alState').textContent==='Пауза');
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
  '--user-data-dir='+home,'--virtual-time-budget=5000','--dump-dom','http://127.0.0.1:'+server.address().port+'/'],
  {timeout:30000,env:{PATH:process.env.PATH,HOME:home,LANG:'C.UTF-8'}});
 if(!stdout.includes('<body>LAB-PASS</body>'))throw Error(stdout.match(/<body>(LAB-FAIL-[\w-]+)/)?.[1]||'Chrome did not finish');
 console.log('PASS Chrome 320/390/1280, navigation, 5 accounts, start, 10 slots, refresh, layout, pause, failure and recovery.');
}finally{server.closeAllConnections();server.close();await rm(home,{recursive:true,force:true,maxRetries:3});}
