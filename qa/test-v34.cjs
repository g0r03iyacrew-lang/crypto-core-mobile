// Test fixtures are deliberately artificial and exist ONLY in QA.
// Run: node qa/test-v34.cjs (requires Playwright and local Chromium).
const assert=require('node:assert/strict');
const crypto=require('node:crypto');
const http=require('node:http');
const fs=require('node:fs');
const path=require('node:path');
const {chromium}=require('playwright');
const root=path.resolve(__dirname,'..');
const names='BTC ETH SOL BNB XRP ADA DOGE AVAX LINK DOT LTC BCH UNI NEAR ATOM APT SUI FIL ARB OP'.split(' ');
const key='QA_ONLY_API_123456',secret='QA_ONLY_HMAC_123456789';
const now=Date.now();
let passed=0;
function check(name,condition){assert.ok(condition,name);passed++;console.log('PASS '+name);}
(async()=>{
 const server=http.createServer((req,res)=>{
   const name=new URL(req.url,'http://localhost').pathname.slice(1)||'index.html';
   if(!['index.html','bybit-v34.js','core-v34.js','manifest.webmanifest','sw.js','icon.png'].includes(name)){res.writeHead(404);res.end();return;}
   const filename=path.join(root,name);if(!fs.existsSync(filename)){res.writeHead(404);res.end();return;}
   res.setHeader('content-type',name.endsWith('.html')?'text/html':name.endsWith('.js')?'application/javascript':name.endsWith('.png')?'image/png':'application/json');res.end(fs.readFileSync(filename));
 });
 await new Promise(r=>server.listen(0,'127.0.0.1',r));
 const port=server.address().port;
 const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH||chromium.executablePath(),headless:true,args:['--no-sandbox']});
 try{
  const ctx=await browser.newContext({viewport:{width:390,height:844},isMobile:true,hasTouch:true,deviceScaleFactor:2,serviceWorkers:'block'});
  let permission=1,authError=null,failFunding=false,failMarket=false,signed=0,allGet=true,unexpectedHosts=0,errors=[];
  const requestPaths=new Set();
  await ctx.route('https://api.bybit.com/**',async route=>{
   const req=route.request(),u=new URL(req.url()),p=u.pathname,h=req.headers();
   requestPaths.add(p);
   if(req.method()!=='GET')allGet=false;
   let result,code=0;
   if(p==='/v5/market/time')result={timeNano:String(Date.now()*1000000)};
   else if(p==='/v5/market/tickers'){
     if(failMarket){await route.abort();return;}
     result={category:'spot',list:names.map(n=>({symbol:n+'USDT',lastPrice:'101.5',bid1Price:'101.49',ask1Price:'101.51'}))};
   }else if(p==='/v5/market/kline'){
     const ms=Number(u.searchParams.get('interval'))*60000,limit=Number(u.searchParams.get('limit'));
     const end=u.searchParams.has('end')?Number(u.searchParams.get('end'))+1:Math.floor(Date.now()/ms)*ms;
     const start=u.searchParams.has('start')?Number(u.searchParams.get('start')):end-limit*ms;
     const list=[];
     for(let i=start;i<end;i+=ms){
       const n=100+Math.sin(i/ms/12)*1.5;list.push([String(i),String(n),String(n+1),String(n-1),String(n+.1),'100','10000']);
     }
     result={category:'spot',symbol:u.searchParams.get('symbol'),list:list.reverse()};
   }else{
     signed++;
     assert.equal(h['x-bapi-api-key'],key);
     const msg=h['x-bapi-timestamp']+key+h['x-bapi-recv-window']+u.search.slice(1);
     assert.equal(h['x-bapi-sign'],crypto.createHmac('sha256',secret).update(msg).digest('hex'));
     assert(!req.url().includes(secret));
     assert(!JSON.stringify(h).includes(secret));
     if(p==='/v5/user/query-api'){
       if(authError!==null)code=authError;
       result={readOnly:permission,deadlineDay:90};
     }else if(p==='/v5/account/wallet-balance')result={list:[{accountType:'UNIFIED',totalEquity:'24.75',totalWalletBalance:'24.75',totalAvailableBalance:'20',totalPerpUPL:'',coin:[{coin:'USDT',walletBalance:'24.75',usdValue:'24.75',locked:'4.75',spotBorrow:'0'}]}]};
     else if(p==='/v5/asset/transfer/query-account-coins-balance'){if(failFunding)code=10005;result={accountType:'FUND',balance:[{coin:'BTC',walletBalance:'.001',transferBalance:'.001'}]};}
     else if(p==='/v5/order/realtime')result={category:'spot',list:[{symbol:'BTCUSDT',side:'Buy',orderStatus:'New',price:'101',qty:'.01'}],nextPageCursor:''};
     else if(p==='/v5/execution/list')result={category:'spot',list:[{symbol:'BTCUSDT',side:'Sell',execTime:String(now),execQty:'.01',execPrice:'101',execFee:'.001',execId:'qa1',orderId:'qa2'}],nextPageCursor:''};
     else{throw Error('Unexpected API endpoint '+p)}
   }
   await route.fulfill({status:200,headers:{'access-control-allow-origin':'*'},contentType:'application/json',body:JSON.stringify({retCode:code,retMsg:code?'test-error':'OK',result})});
  });
  await ctx.route('https://api.bybit.eu/**',async route=>{unexpectedHosts++;await route.abort();});
  const p=await ctx.newPage();p.on('pageerror',e=>errors.push(e.message));
  await p.goto('http://127.0.0.1:'+port);
  await p.waitForFunction(()=>document.querySelector('#feed').textContent.includes('20/20'));
  check('20 fresh pairs / preserved scanner',await p.locator('#market button').count()===20);
  check('no virtual balance on cold start',!(await p.locator('#stats').innerText()).includes('110')&&(await p.locator('#stats').innerText()).includes('—'));
  check('no document overflow at iPhone width',await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));
  check('legacy format parser and whitespace',await p.evaluate(()=>Bybit34.parseKeys('YOUR_API_KEY= "QA_ALPHA_123"\nYOUR_SECRET_KEY= QA_BETA_123').secret==='QA_BETA_123'));
  check('invalid input rejected without leaking content',await p.evaluate(()=>{try{Bybit34.parseKeys('API_KEY=xyz');return false}catch(e){return !e.message.includes('xyz')}}));
  check('duplicate credentials rejected',await p.evaluate(()=>{try{Bybit34.parseKeys('API_KEY=QA_ALPHA_123\nAPI_KEY=QA_BETA_123\nAPI_SECRET=QA_GAMMA_123');return false}catch{return true}}));
  check('trade endpoint blocked by allowlist',await p.evaluate(async()=>{try{await Bybit34.request('global','/v5/order/create');return false}catch{return true}}));
  check('unknown host blocked',await p.evaluate(async()=>{try{await Bybit34.request('evil','/v5/market/time');return false}catch{return true}}));
  const file=()=>p.locator('#keyFile').setInputFiles({name:'qa-only.txt',mimeType:'text/plain',buffer:Buffer.from('API_KEY='+key+'\nAPI_SECRET='+secret)});
  permission=0;await file();await p.locator('#connect').click();await p.waitForFunction(()=>document.querySelector('#accountStatus').textContent.includes('Ключ не только для чтения'));
  check('read-write API is rejected and not stored',await p.evaluate(async()=>!(await Bybit34.saved())));
  check('never requests balance before permission check',!requestPaths.has('/v5/account/wallet-balance'));
  authError=10003;permission=1;await file();await p.locator('#connect').click();await p.waitForFunction(()=>document.querySelector('#accountStatus').textContent.includes('Ключ недействителен'));
  check('invalid key failure keeps account blank',!(await p.locator('#stats').innerText()).includes('24.75'));
  authError=null;await file();await p.locator('#connect').click();await p.waitForFunction(()=>document.querySelector('#accountStatus').textContent.includes('4/4'));
  check('authenticated sections rendered', (await p.locator('#stats').innerText()).includes('24.75')&&(await p.locator('#orders').innerText()).includes('BTCUSDT')&&(await p.locator('#log').innerText()).includes('Sell'));
  check('missing derivative value not fabricated', (await p.locator('#stats').innerText()).includes('—'));
  check('HMAC key is nonextractable', await p.evaluate(async()=>{const c=await Bybit34.saved();return !!c&&!c.hmac.extractable&&c.secret===undefined}));
  check('plaintext secret absent from localStorage',await p.evaluate(s=>!JSON.stringify(localStorage).includes(s),secret));
  await p.reload();await p.waitForFunction(()=>document.querySelector('#accountStatus').textContent.includes('4/4'));
  check('automatic restoration after reload',await p.locator('#refreshAccount').isEnabled());
  failFunding=true;await p.locator('#refreshAccount').click();await p.waitForFunction(()=>document.querySelector('#accountStatus').textContent.includes('3/4'));
  check('partial failure explicitly shown', (await p.locator('#funding').innerText()).includes('Нет нужного разрешения')&&(await p.locator('#stats').innerText()).includes('24.75'));
  failFunding=false;
  await p.locator('#btRun').click();await p.waitForFunction(()=>document.querySelector('#btStatus').textContent.includes('Историческая модель'),{},{timeout:20000});
  check('historical analysis uses complete chronological Bybit candles and separate percent result', (await p.locator('#btResult').innerText()).includes('Оценка доходности')&&!(await p.locator('#btResult').innerText()).includes('USDT'));
  await p.locator('#stop').click();check('pause hides stale private balances',!(await p.locator('#stats').innerText()).includes('24.75'));
  p.once('dialog',d=>d.accept());await p.locator('#forget').click();await p.waitForFunction(()=>document.querySelector('#accountStatus').textContent.includes('Ключ удалён'));
  check('key deleted from device storage',await p.evaluate(async()=>!(await Bybit34.saved())));
  check('account remains disconnected',!(await p.locator('#stats').innerText()).includes('24.75'));
  failMarket=true;await p.locator('#start').click();await p.waitForFunction(()=>document.querySelector('#feed').textContent.includes('Нет свежих данных'));
  check('market failure clears real-time signals',(await p.locator('#agents').innerText()).includes('недоступен'));
  check('API requests GET only, no unintended region switch',allGet&&unexpectedHosts===0&&signed>0);
  check('no runtime JS errors',errors.length===0);
  console.log('TOTAL '+passed+' passed; browser fixtures only, no real account used.');
  await ctx.close();
 }finally{await browser.close();server.close();}
})().catch(e=>{console.error(e);process.exit(1);})
