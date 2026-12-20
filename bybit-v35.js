/* CRYPTO CORE 3.5 — local HMAC, official mainnet HTTPS only. READ ONLY.
 * No external libraries, no third-party proxy, redirects or credential uploads. */
'use strict';
globalThis.Bybit34=(()=>{
 const HOSTS=Object.freeze({global:'https://api.bybit.com',eu:'https://api.bybit.eu'});
 const PUBLIC=new Set(['/v5/market/time','/v5/market/tickers','/v5/market/kline']);
 const PRIVATE=new Set(['/v5/user/query-api','/v5/account/wallet-balance','/v5/asset/transfer/query-account-coins-balance','/v5/order/realtime','/v5/execution/list']);
 const ERRORS={10002:'Время запроса не совпало с сервером',10003:'Ключ недействителен или относится к другой среде/региону. Проверьте регион создания и срок ключа',10004:'Неверная подпись. Проверьте API Secret',10005:'Нет нужного разрешения API',10006:'Превышен лимит запросов',10007:'Не удалось подтвердить пользователя',10009:'IP заблокирован биржей',10010:'IP не совпадает с ограничениями ключа',33004:'Истёк срок действия ключа',10017:'Метод API не доступен'};
 class APIError extends Error{constructor(code,msg){super(msg||('Bybit '+code+' · '+(ERRORS[code]||'Запрос не выполнен')));this.code=code;}}
 function parseKeys(text){
   if(typeof text!=='string'||text.length>4096)throw Error('Файл должен быть небольшим текстовым файлом с двумя ключами');
   const aliases={API_KEY:'apiKey',YOUR_API_KEY:'apiKey',BYBIT_API_KEY:'apiKey',API_SECRET:'secret',SECRET_KEY:'secret',YOUR_SECRET_KEY:'secret',YOUR_API_SECRET:'secret',BYBIT_API_SECRET:'secret',BYBIT_SECRET_KEY:'secret',API_SECRET_KEY:'secret',SECRET:'secret'};
   const result={};
   function put(k,v){
     const direct={apiKey:'apiKey',apiSecret:'secret',secret:'secret'};
     const key=Object.hasOwn(aliases,k.toUpperCase())?aliases[k.toUpperCase()]:Object.hasOwn(direct,k)?direct[k]:null;
     if(!key||typeof v!=='string')throw Error('Неверные названия полей. Используйте API_KEY и API_SECRET');
     if(Object.hasOwn(result,key))throw Error('Найдено повторное поле ключа');
     v=v.trim().replace(/^["'“‘]|["'”’]$/g,'').trim();
     if(!/^[A-Za-z0-9_+./=-]{8,256}$/.test(v)||/^(YOUR_|PASTE_|REPLACE_|INSERT_|API_KEY$|API_SECRET$)/i.test(v))throw Error('Пустой или неверный формат значения ключа');
     result[key]=v;
   }
   text=text.replace(/^\uFEFF/,'').trim();
   if(text.startsWith('{')){
     let data;try{data=JSON.parse(text)}catch{throw Error('Повреждён JSON-файл')}
     if(!data||Array.isArray(data)||typeof data!=='object')throw Error('Неверный формат JSON');
     for(const [k,v] of Object.entries(data))put(k,v);
   }else{
     const lines=text.split(/\r?\n/).map(x=>x.trim()).filter(x=>x&&!x.startsWith('#'));
     if(lines.length===2&&!lines.some(x=>/^[A-Z_]+\s*[:=]/i.test(x))){put('API_KEY',lines[0]);put('API_SECRET',lines[1]);}
     else for(const line of lines){const m=line.match(/^([A-Za-z_]+)\s*[:=]\s*(.+)$/);if(!m)throw Error('Каждый ключ должен быть на одной строке');put(m[1],m[2]);}
   }
   if(!result.apiKey||!result.secret)throw Error('Нужны API_KEY и API_SECRET');
   return result;
 }
 const enc=new TextEncoder();
 async function importCredential(keys,region){
   if(!Object.hasOwn(HOSTS,region))throw Error('Неизвестный регион биржи');
   if(!globalThis.crypto?.subtle)throw Error('Нужен защищённый HTTPS-контекст');
   const bytes=enc.encode(keys.secret);
   try{
     const hmac=await crypto.subtle.importKey('raw',bytes,{name:'HMAC',hash:'SHA-256'},false,['sign']);
     return {apiKey:keys.apiKey,hmac,region};
   }finally{bytes.fill(0);keys.secret='';}
 }
 function checkCredential(c){
   if(!c||!Object.hasOwn(HOSTS,c.region)||typeof c.apiKey!=='string'||!c.hmac||c.hmac.extractable!==false||c.hmac.algorithm?.name!=='HMAC'||c.hmac.algorithm?.hash?.name!=='SHA-256'||!c.hmac.usages.includes('sign'))throw Error('Локальные данные ключа недоступны; импортируйте заново');
   return c;
 }
 async function signature(c,timestamp,window,query){
   checkCredential(c);
   const v=await crypto.subtle.sign('HMAC',c.hmac,enc.encode(String(timestamp)+c.apiKey+String(window)+query));
   return Array.from(new Uint8Array(v),b=>b.toString(16).padStart(2,'0')).join('');
 }
 async function request(region,path,params={},credential=null,offset=0){
   if(!Object.hasOwn(HOSTS,region)||!(credential?PRIVATE:PUBLIC).has(path))throw Error('Запрещённый метод или адрес API');
   const query=new URLSearchParams(Object.entries(params).map(([k,v])=>[k,String(v)])).toString();
   const headers={};
   if(credential){
     checkCredential(credential);
     if(credential.region!==region)throw Error('Ключ привязан к другому региону');
     const ts=Math.round(Date.now()+offset),window=5000;
     Object.assign(headers,{'X-BAPI-API-KEY':credential.apiKey,'X-BAPI-TIMESTAMP':String(ts),'X-BAPI-RECV-WINDOW':String(window),'X-BAPI-SIGN':await signature(credential,ts,window,query)});
   }
   const ac=new AbortController(),timeout=setTimeout(()=>ac.abort(),12000);
   try{
     const response=await fetch(HOSTS[region]+path+(query?'?'+query:''),{method:'GET',headers,signal:ac.signal,credentials:'omit',cache:'no-store',redirect:'error',referrerPolicy:'no-referrer',mode:'cors'});
     if(!response.ok)throw new APIError('HTTP '+response.status,'HTTP '+response.status+' · запрос отклонён биржей или сетью');
     let b;try{b=await response.json()}catch{throw Error('Биржа не вернула JSON')}
     if(!b||typeof b.retCode!=='number')throw Error('Непроверенный ответ API');
     if(b.retCode!==0)throw new APIError(b.retCode);
     if(!b.result||typeof b.result!=='object')throw Error('В ответе API нет данных');
     return b.result;
   }catch(e){
     if(e?.name==='AbortError')throw Error('Тайм-аут Bybit');
     if(e instanceof TypeError)throw Error('Нет доступа к Bybit: сеть, регион или политика CORS браузера');
     throw e;
   }finally{clearTimeout(timeout);}
 }
 async function clock(region){
   const before=Date.now(),r=await request(region,'/v5/market/time'),after=Date.now();
   const time=Number(r.timeNano)/1e6;
   if(!Number.isFinite(time)||time<=0||after-before>10000)throw Error('Не удалось синхронизировать время Bybit');
   return {time,offset:time-(before+after)/2};
 }
 function verifyReadOnly(info){
   if(info.readOnly!==1&&info.readOnly!=='1')throw Error('Ключ не только для чтения. Отозвите его и создайте ключ Read-Only.');
   if(info.rsaPublicKey)throw Error('Нужен системный HMAC-ключ, не RSA');
   return true;
 }
 async function authorize(c){
   checkCredential(c);
   let {offset}=await clock(c.region),info;
   try{info=await request(c.region,'/v5/user/query-api',{},c,offset)}
   catch(e){if(e.code!==10002)throw e;({offset}=await clock(c.region));info=await request(c.region,'/v5/user/query-api',{},c,offset)}
   verifyReadOnly(info);
   const expiry=finite(info.deadlineDay);
   return {offset,expiry:expiry!==null&&expiry>=0?expiry:null};
 }
 function finite(value){return (typeof value==='number'||typeof value==='string'&&value.trim()!=='')&&Number.isFinite(Number(value))?Number(value):null}
 function amount(value){return finite(value)}
 function parseWallet(r){
   if(!Array.isArray(r.list))throw Error('Неверный ответ о балансе Unified');
   const list=r.list.filter(a=>a.accountType==='UNIFIED');if(list.length!==1||!Array.isArray(list[0].coin))throw Error('Биржа не вернула счёт Unified');
   const a=list[0],assets=a.coin.map(c=>({coin:String(c.coin||''),wallet:amount(c.walletBalance),usd:amount(c.usdValue),locked:amount(c.locked),borrow:amount(c.spotBorrow)}));
   if(assets.some(a=>!a.coin||a.wallet===null))throw Error('Неверные данные активов Unified');
   return {equity:amount(a.totalEquity),wallet:amount(a.totalWalletBalance),available:amount(a.totalAvailableBalance),unrealized:amount(a.totalPerpUPL),assets};
 }
 function parseFunding(r){
   if(r.accountType!=='FUND'||!Array.isArray(r.balance))throw Error('Биржа не вернула баланс Funding');
   const result=r.balance.map(a=>({coin:String(a.coin||''),wallet:amount(a.walletBalance),transfer:amount(a.transferBalance)}));
   if(result.some(a=>!a.coin||a.wallet===null))throw Error('Неверные данные Funding');
   return result;
 }
 function parseList(r){
   if(r.category!=='spot'||!Array.isArray(r.list))throw Error('Биржа не вернула список Spot');
   return {rows:r.list,hasMore:!!r.nextPageCursor};
 }
 function normalizeCandles(r,ms,now){
   if(!Array.isArray(r.list)||!Number.isFinite(now)||!Number.isFinite(ms)||ms<60000)throw Error('Нет свечей');
   const rows=r.list.map(a=>{
     if(!Array.isArray(a)||a.length<6)throw Error('Неверная свеча');
     const nums=a.slice(0,6).map(finite);
     if(nums.some(x=>x===null)||nums[0]<=0||nums[0]%ms!==0||nums.slice(1,5).some(x=>x<=0)||nums[5]<0||nums[2]<Math.max(nums[1],nums[4])||nums[3]>Math.min(nums[1],nums[4])||nums[3]>nums[2])throw Error('Повреждённая свеча');
     return [...nums,nums[0]+ms-1];
   }).filter(r=>r[0]+ms<=now).sort((a,b)=>a[0]-b[0]);
   if(rows.some((r,i)=>i&&r[0]!==rows[i-1][0]+ms))throw Error('Пропуски или дубликаты свечей');
   return rows;
 }
 function ticker(row){
   const bid=finite(row?.bid1Price),ask=finite(row?.ask1Price),live=finite(row?.lastPrice);
   if(bid===null||ask===null||live===null||bid<=0||ask<bid||live<=0)throw Error('Нет достоверной котировки');
   return {bid,ask,live,change24h:finite(row?.price24hPcnt)===null?null:finite(row.price24hPcnt)*100};
 }
 const DB='crypto-core-readonly-v34',STORE='credentials';
 function openDB(){
   return new Promise((ok,no)=>{
     if(!globalThis.indexedDB){no(Error('Хранилище недоступно'));return;}
     let done=false;
     const finish=(err,db)=>{if(done){db?.close();return;}done=true;clearTimeout(timer);err?no(err):ok(db);};
     const timer=setTimeout(()=>finish(Error('Хранилище не ответило')),6000);
     let r;try{r=indexedDB.open(DB,1)}catch{finish(Error('Хранилище недоступно'));return}
     r.onupgradeneeded=()=>{if(!r.result.objectStoreNames.contains(STORE))r.result.createObjectStore(STORE)};
     r.onsuccess=()=>finish(null,r.result);r.onerror=()=>finish(Error('Хранилище недоступно'));r.onblocked=()=>finish(Error('Хранилище заблокировано'));
   });
 }
 async function storeOp(mode,action){
   const db=await openDB();
   try{return await new Promise((ok,no)=>{
     let tx,r,done=false;
     const finish=(err,value)=>{if(done)return;done=true;clearTimeout(timer);err?no(err):ok(value);};
     const timer=setTimeout(()=>{try{tx?.abort()}catch{}finish(Error('Хранилище не завершило операцию'));},6000);
     try{tx=db.transaction(STORE,mode);r=action(tx.objectStore(STORE));}catch{finish(Error('Хранилище недоступно'));return}
     tx.oncomplete=()=>finish(null,r.result);tx.onerror=tx.onabort=()=>finish(Error('Не удалось изменить локальное хранилище'));
   });}finally{db.close();}
 }
 const saved=()=>storeOp('readonly',s=>s.get('account'));
 const save=c=>{checkCredential(c);return storeOp('readwrite',s=>s.put(c,'account'));};
 const forget=()=>storeOp('readwrite',s=>s.delete('account'));
 return Object.freeze({HOSTS,parseKeys,importCredential,checkCredential,signature,request,clock,verifyReadOnly,authorize,parseWallet,parseFunding,parseList,normalizeCandles,ticker,saved,save,forget,finite});
})();
