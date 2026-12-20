/* CRYPTO CORE 3.5 QA: isolated synthetic responses; NEVER used by application. */
'use strict';
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm'),assert=require('node:assert/strict'),{webcrypto,createHmac}=require('node:crypto');
const root=path.join(__dirname,'..');
const api=fs.readFileSync(path.join(root,'bybit-v35.js'),'utf8'),core=fs.readFileSync(path.join(root,'core-v35.js'),'utf8'),html=fs.readFileSync(path.join(root,'index.html'),'utf8');
const ids=[...html.matchAll(/\bid="([^"]+)"/g)].map(x=>x[1]);
const names='BTC ETH SOL BNB XRP ADA DOGE AVAX LINK DOT LTC BCH UNI NEAR ATOM APT SUI FIL ARB OP'.split(' ');
const key='QA_ONLY_KEY_NOT_REAL',secret='QA_ONLY_SECRET_NOT_REAL';
const fixtureNow=Math.floor(Date.now()/60000)*60000+10000;
let pass=0,calls=[],readOnly=1,authError=null,failFunding=false,failMarket=false,invalidShape=false,saved;
const check=(name,ok)=>{assert.ok(ok,name);pass++;console.log('PASS '+name)};
const delay=ms=>new Promise(r=>setTimeout(r,ms));
async function until(fn){for(let i=0;i<500;i++){if(fn())return;await delay(2)}throw Error('Timed out waiting for condition')}
function mockDB(){
 const db={close(){},createObjectStore(){},transaction(){
   const tx={objectStore(){return {
     get(){return task(saved)},put(c){saved=c;return task('account')},delete(){saved=undefined;return task(undefined)}
   }}};
   function task(result){const req={result};setTimeout(()=>tx.oncomplete?.(),0);return req}
   return tx;
 }};
 return {open(){const r={result:db};setTimeout(()=>r.onsuccess?.(),0);return r}};
}
class Element{
 constructor(){this.children=[];this._text='';this.value='';this.checked=true;this.disabled=false;this.files=[];this.style={};this.attrs={};this.hidden=false;this.clientWidth=350;this.width=350;this.height=230;}
 get textContent(){return this._text+this.children.map(x=>x.textContent).join(' ')}
 set textContent(x){this._text=String(x);this.children=[]}
 set innerHTML(x){this.textContent=x}
 get innerHTML(){return this.textContent}
 append(...nodes){this.children.push(...nodes)}
 replaceChildren(...nodes){this._text='';this.children=nodes}
 add(option){if(!this.value)this.value=option.value;this.append(option)}
 setAttribute(k,v){this.attrs[k]=v}
 removeAttribute(k){delete this.attrs[k]}
 getContext(){return new Proxy({}, {get:()=>()=>{}})}
 click(){return this.onclick?.()}
}
class Option extends Element{constructor(t,v){super();this.textContent=t;this.value=v;}}
const els=Object.fromEntries(ids.map(id=>[id,new Element()]));for(const v of ['Market','Forecast','Account','Lab'])els['view'+v].hidden=true;
Object.assign(els.region,{value:'global'});els.btDays.value='7';els.btInterval.value='1m';els.marketSort.value='list';els.remember.checked=true;
const events={};const storage=new Map();
const doc={hidden:false,getElementById:id=>els[id],createElement:()=>new Element(),addEventListener:(k,fn)=>events[k]=fn};
function candles(u){
 const ms=Number(u.searchParams.get('interval'))*60000,limit=Number(u.searchParams.get('limit'));
 const end=u.searchParams.has('end')?Number(u.searchParams.get('end'))+1:Math.floor(fixtureNow/ms)*ms;
 const start=u.searchParams.has('start')?Number(u.searchParams.get('start')):end-limit*ms;
 let list=[];for(let i=start;i<end;i+=ms){let v=100+1.5*Math.sin(i/ms/12);list.push([String(i),String(v),String(v+1),String(v-1),String(v+.1),'100','20000']);}
 return {category:'spot',symbol:u.searchParams.get('symbol'),list:list.reverse()};
}
async function mockFetch(url,opts){
 const u=new URL(url),p=u.pathname,h=opts.headers;calls.push({p,host:u.host,method:opts.method});
 assert.equal(opts.method,'GET');assert.equal(opts.credentials,'omit');assert.equal(opts.redirect,'error');
 assert.equal(u.host,'api.bybit.com');
 let result,code=0;
 if(p==='/v5/market/time')result={timeNano:String(fixtureNow*1000000)};
 else if(p==='/v5/market/tickers'){
   if(failMarket)throw new TypeError('network test');
   result={category:'spot',list:names.map(n=>({symbol:n+'USDT',lastPrice:'101.5',bid1Price:'101.49',ask1Price:'101.51',price24hPcnt:'0.012'}))};
 }else if(p==='/v5/market/kline')result=candles(u);
 else {
   assert.equal(h['X-BAPI-API-KEY'],key);
   assert.equal(h['X-BAPI-SIGN'],createHmac('sha256',secret).update(h['X-BAPI-TIMESTAMP']+key+h['X-BAPI-RECV-WINDOW']+u.search.slice(1)).digest('hex'));
   assert.ok(!JSON.stringify(h).includes(secret)&&!url.includes(secret));
   if(p==='/v5/user/query-api'){if(authError!==null)code=authError;result={readOnly,deadlineDay:90};}
   else if(p==='/v5/account/wallet-balance')result=invalidShape?{list:[]}:{list:[{accountType:'UNIFIED',totalEquity:'24.75',totalWalletBalance:'24.75',totalAvailableBalance:'20',totalPerpUPL:'',coin:[{coin:'USDT',walletBalance:'24.75',usdValue:'24.75',locked:'4.75',spotBorrow:'0'}]}]};
   else if(p==='/v5/asset/transfer/query-account-coins-balance'){if(failFunding)code=10005;result={accountType:'FUND',balance:[{coin:'BTC',walletBalance:'.001',transferBalance:'.001'}]};}
   else if(p==='/v5/order/realtime')result={category:'spot',list:[{symbol:'BTCUSDT',side:'Buy',orderStatus:'New',price:'101',qty:'.01'}],nextPageCursor:''};
   else if(p==='/v5/execution/list')result={category:'spot',list:[{symbol:'BTCUSDT',side:'Sell',execTime:String(Date.now()),execQty:'.01',execPrice:'101',execFee:'.001'}],nextPageCursor:''};
   else throw Error('Unexpected endpoint '+p);
 }
 return {ok:true,json:async()=>({retCode:code,retMsg:code?'test-error':'OK',result})};
}
const ctx=vm.createContext({console,crypto:webcrypto,TextEncoder,URLSearchParams,URL,AbortController,fetch:mockFetch,indexedDB:mockDB(),document:doc,navigator:{},location:{protocol:'http:'},Option,devicePixelRatio:1,confirm:()=>true,localStorage:{getItem:k=>storage.get(k)||null,setItem:(k,v)=>storage.set(k,v)},setTimeout:(fn,ms)=>setTimeout(fn,Math.min(ms,2)===ms?ms:(ms===12000||ms===6000)?ms:1),clearTimeout,setInterval:()=>1,clearInterval:()=>{},addEventListener:(k,fn)=>events[k]=fn});
ctx.window=ctx;
vm.runInContext(api,ctx,{filename:'bybit-v35.js'});
vm.runInContext(fs.readFileSync(path.join(root,'forecast-v35.js'),'utf8'),ctx,{filename:'forecast-v35.js'});
const B=ctx.Bybit34,F=ctx.Forecast35;
(async()=>{
 check('old named format',B.parseKeys('YOUR_API_KEY= "QA_ALPHA_123"\nYOUR_SECRET_KEY= QA_BETA_123').secret==='QA_BETA_123');
 check('BOM, comments, spaces',B.parseKeys('\uFEFF# comment\n API_KEY = QA_ALPHA_123\n API_SECRET=QA_BETA_123').apiKey==='QA_ALPHA_123');
 check('JSON',B.parseKeys('{"apiKey":"QA_ALPHA_123","apiSecret":"QA_BETA_123"}').secret==='QA_BETA_123');
 assert.throws(()=>B.parseKeys('API_KEY=xyz'));check('bad format rejected',true);
 assert.throws(()=>B.parseKeys('API_KEY=QA_ALPHA_123\nAPI_KEY=QA_BETA_123\nAPI_SECRET=QA_GAMMA_123'));check('duplicate rejected',true);
 const c=await B.importCredential({apiKey:key,secret},'global');
 check('HMAC exactly matches Node OpenSSL',await B.signature(c,12345,5000,'accountType=UNIFIED')===createHmac('sha256',secret).update('12345'+key+'5000accountType=UNIFIED').digest('hex'));
 await assert.rejects(()=>webcrypto.subtle.exportKey('raw',c.hmac));check('key nonextractable',true);
 await assert.rejects(()=>B.request('global','/v5/order/create',{},c));check('create-order blocked',true);
 await assert.rejects(()=>B.request('global','/v5/asset/withdraw/create',{},c));check('withdraw blocked',true);
 await assert.rejects(()=>B.request('x','/v5/market/time'));check('custom host rejected',true);
 await assert.rejects(()=>B.request('eu','/v5/user/query-api',{},c));check('cross-region credential blocked',true);
 assert.throws(()=>B.parseWallet({list:[]}));check('invalid/empty account response not represented as zero',true);
 const valid=B.parseWallet({list:[{accountType:'UNIFIED',totalEquity:'0',totalAvailableBalance:'',coin:[]}]});
 check('real zero distinguished from blank',valid.equity===0&&valid.available===null);
 assert.throws(()=>B.normalizeCandles({list:[['60000','1','2','0.5','1','1'],['180000','1','2','0.5','1','1']]},60000,300000));check('gapped candles rejected',true);
 assert.throws(()=>B.ticker({bid1Price:'2',ask1Price:'1',lastPrice:'2'}));check('invalid bid/ask rejected',true);
 check('HTML unique IDs and complete UI references',new Set(ids).size===ids.length&&[...core.matchAll(/\$\(['"]([^'"]+)['"]\)/g)].every(m=>ids.includes(m[1])));
 const start=Math.floor(Date.now()/F.STEP)*F.STEP-F.N*F.STEP;
 const r=Array.from({length:F.N},(_,i)=>{const a=100+1.9*Math.sin(i/15)+.001*i;return [start+i*F.STEP,a,a+.4,a-.4,a+.05,100+i%7]});
 const result=F.analyze(r);
 check('three forecast horizons and exact 2400 bars',result.count===2400&&result.results.map(x=>x.horizon).join(',')==='15,30,60');
 check('chronological split has no label crossing',result.results.every(x=>x.trainLastLabel<x.testFirstAnchor&&x.testCount>=40));
 check('probabilities finite and sum to one',result.results.every(x=>Math.abs(x.p.reduce((a,b)=>a+b,0)-1)<1e-10&&x.p.every(p=>p>=0&&p<=1)&&Number.isFinite(x.brier)));
 check('feature vector cannot see future bars',JSON.stringify(F.vector(r,50))===JSON.stringify(F.vector(r.slice(0,51),50)));
 let broken=r.map(x=>x.slice());broken[501][0]+=F.STEP;assert.throws(()=>F.analyze(broken));check('forecast rejects gap/duplicate',true);
 const flat=r.map(x=>[x[0],100,100,100,100,0]);const flatResult=F.analyze(flat);check('unskilled flat model abstains',flatResult.results.every(x=>!x.usable&&x.direction===null&&x.range===null));
 vm.runInContext(core,ctx,{filename:'core-v35.js'});
 await until(()=>els.feed.textContent.includes('20/20'));
 check('20 fresh pairs / preserved scanner',els.market.children.length===20);
 check('cold start no fake balance',!els.stats.textContent.includes('110')&&els.stats.textContent.includes('—'));
 check('home navigation visible and other sections hidden',!els.viewHome.hidden&&els.viewMarket.hidden&&els.viewAccount.hidden);

 const klineBefore=calls.filter(x=>x.p==='/v5/market/kline').length;
 await vm.runInContext('refreshMarket()',ctx);
 check('same-minute closed candles reused (no new kline calls)',calls.filter(x=>x.p==='/v5/market/kline').length===klineBefore);
 els.navMarket.click();check('market navigation',!els.viewMarket.hidden&&els.viewHome.hidden&&els.navMarket.attrs['aria-current']==='page');
 els.marketSearch.value='eth';els.marketSearch.oninput();check('pair search',els.market.children.length===1&&els.market.textContent.includes('ETH/USDT'));
 els.market.children[0].click();check('pair selection sync',els.pair.value==='ETH'&&els.forecastPair.textContent==='ETH/USDT');
 els.favoritePair.click();els.marketSearch.value='';els.marketSearch.oninput();els.favoriteOnly.click();check('favorite filtering',els.market.children.length===1&&els.market.textContent.includes('ETH/USDT'));
 els.favoriteOnly.click();els.navForecast.click();
 await until(()=>els.forecastStatus.textContent.includes('2400 закрытых свечей'));
 check('forecast full history and test metrics',els.forecastValidation.textContent.includes('Brier модели')&&els.forecastValidation.textContent.includes('Отложенная проверка'));
 els.h60.click();check('forecast horizon switch',els.h60.attrs['aria-pressed']==='true'&&els.forecastValidation.textContent.includes('Brier'));
 vm.runInContext('forecastData.expires=Date.now()-1;renderForecast()',ctx);check('expired forecast cannot be displayed',els.forecastResult.textContent.includes('Нет актуального'));
 els.navAccount.click();check('leaving forecast invalidates result',els.viewForecast.hidden&&els.forecastResult.textContent.includes('Нет актуального'));
 function file(){els.keyFile.files=[{size:key.length+secret.length+32,text:async()=>('API_KEY='+key+'\nAPI_SECRET='+secret)}];els.keyFile.onchange();}
 readOnly=0;file();await els.connect.click();
 check('read-write API rejected before balance requests',els.accountStatus.textContent.includes('Ключ не только для чтения')&&!saved&&!calls.some(x=>x.p==='/v5/account/wallet-balance'));
 readOnly=1;authError=10003;file();await els.connect.click();
 check('10003 explicit; balance blank',els.accountStatus.textContent.includes('10003')&&!els.stats.textContent.includes('24.75'));
 authError=null;file();await els.connect.click();await until(()=>els.accountStatus.textContent.includes('4/4'));
 check('all account sections render',els.homeEquity.textContent.includes('24.75')&&els.stats.textContent.includes('24.75')&&els.orders.textContent.includes('BTCUSDT')&&els.log.textContent.includes('Sell'));
 check('persist only nonextractable key, not raw secret',saved&&!saved.hmac.extractable&&saved.secret===undefined&&!JSON.stringify([...storage]).includes(secret));
 failFunding=true;await vm.runInContext('refreshAccount()',ctx);
 check('partial failure explicitly shown',els.accountStatus.textContent.includes('3/4')&&els.funding.textContent.includes('10005')&&els.stats.textContent.includes('24.75'));
 failFunding=false;invalidShape=true;await vm.runInContext('refreshAccount()',ctx);
 check('malformed wallet clears actual balance',!els.stats.textContent.includes('24.75')&&els.positions.textContent.includes('не вернула'));
 invalidShape=false;await vm.runInContext('refreshAccount()',ctx);
 await els.btRun.click();
 check('historical analysis separate percentages',els.btStatus.textContent.includes('Историческая модель')&&els.btResult.textContent.includes('Оценка доходности')&&!els.btResult.textContent.includes('USDT'));
 els.stop.click();
 check('pause clears stale balances and signals',!els.stats.textContent.includes('24.75')&&els.agents.textContent.includes('недоступен'));
 await els.forget.click();
 check('delete credential and clear account',!saved&&els.accountStatus.textContent.includes('Ключ удалён'));
 els.modeManual.click();els.manualKey.value=key;els.manualSecret.value=secret;els.remember.checked=false;els.manualKey.oninput();els.manualSecret.oninput();await els.connect.click();await until(()=>els.accountStatus.textContent.includes('4/4'));
 check('manual connect works and forgets raw inputs',!els.manualKey.value&&!els.manualSecret.value&&!saved&&els.homeEquity.textContent.includes('24.75'));
 await els.forget.click();

 failMarket=true;els.start.click();await until(()=>els.feed.textContent.includes('Нет свежих данных'));
 check('network failure shows error not fallback quotes',els.agents.textContent.includes('недоступен'));
 check('all requests GET to selected official region',calls.every(x=>x.method==='GET'&&x.host==='api.bybit.com'));
 console.log('TOTAL '+pass+' passed. Node integration: mock DOM, mock IndexedDB, test API responses; actual WebCrypto HMAC.');
})().catch(e=>{console.error(e);process.exit(1)});
