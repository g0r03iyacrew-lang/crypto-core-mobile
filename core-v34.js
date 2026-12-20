'use strict';
// CRYPTO CORE 3.4 — same market scanner and analytical engine retained from 3.1.
const B=globalThis.Bybit34;
const names='BTC ETH SOL BNB XRP ADA DOGE AVAX LINK DOT LTC BCH UNI NEAR ATOM APT SUI FIL ARB OP'.split(' ');
const $=id=>document.getElementById(id);
const fmt=n=>Number.isFinite(n)?n.toFixed(2):'—';
const price=n=>Number.isFinite(n)?n.toPrecision(6):'—';
const displayAmount=n=>n===null||!Number.isFinite(n)?'—':String(n);
let region='global',assets=names.map(n=>({n,h:[],fresh:false,error:'Ожидание'})),
    marketTimer=null,marketBusy=false,marketEpoch=0,marketAt=0,accountTimer=null,accountBusy=false,accountEpoch=0,credential=null,account=null,accountAt=0,manualPause=false,accountPaused=false,sessionPeak=null,sessionDay=null,dayStart=null,authBusy=false,initialized=false;
for(const n of names){$('pair').add(new Option(n+'/USDT',n));$('btPair').add(new Option(n+'/USDT',n));}
const tile=(label,value)=>{const t=document.createElement('div');t.className='tile';const l=document.createElement('small');l.textContent=label;const v=document.createElement('div');v.className='big';v.textContent=value;t.append(l,v);return t;};
const row=(el,parts)=>{const d=document.createElement('div');d.className='listrow';d.textContent=parts.join(' · ');el.append(d);};
const clean=s=>String(s??'—').slice(0,120);
const timeText=n=>Number.isFinite(n)&&n>0?new Date(n).toLocaleString('ru-RU'):'—';
const numberText=v=>B.finite(v)===null?'—':String(v);
const errorText=e=>e instanceof Error?e.message:'Не удалось получить данные';
function setButtons(){
 $('region').disabled=authBusy||!!credential;$('connect').disabled=authBusy||!initialized||!$('keyFile').files?.length||!!credential;
 $('keyFile').disabled=authBusy||!!credential||!initialized;$('remember').disabled=authBusy||!!credential;
 $('forget').disabled=authBusy||!initialized;
 $('refreshAccount').disabled=authBusy||accountBusy||!credential;
 $('export').disabled=!credential||!account?.fills?.ok||accountPaused;
}
function clearAccount(){account=null;accountAt=0;sessionPeak=dayStart=sessionDay=null;renderAccount();}
function clearMarkets(){assets=names.map(n=>({n,h:[],fresh:false,error:'Ожидание'}));marketAt=0;renderMarket();}
function stopMarket(label='Пауза'){
 clearInterval(marketTimer);marketTimer=null;marketEpoch++;marketBusy=false;
 assets.forEach(a=>a.fresh=false);$('feed').textContent='Мониторинг приостановлен';$('status').textContent=label;renderMarket();
}
function stopAccount(){clearInterval(accountTimer);accountTimer=null;accountEpoch++;accountBusy=false;accountPaused=true;if(credential){$('accountStatus').textContent='Мониторинг счёта приостановлен. Данные не актуализируются.';renderAccount();}setButtons();}
function startMarket(){
 if(marketTimer||document.hidden)return;
 manualPause=false;marketTimer=setInterval(refreshMarket,20000);refreshMarket();
}
function startAccount(){
 if(!credential||document.hidden)return;
 accountPaused=false;
 if(!accountTimer)accountTimer=setInterval(()=>refreshAccount(),30000);
 refreshAccount();
}
async function refreshMarket(){
 if(marketBusy||!marketTimer||document.hidden)return;
 const epoch=marketEpoch,R=region,started=Date.now();marketBusy=true;
 $('status').textContent='Получение котировок Bybit…';
 try{
   const {time:now}=await B.clock(R);
   const tick=await B.request(R,'/v5/market/tickers',{category:'spot'});
   if(!Array.isArray(tick.list)||tick.category!=='spot')throw Error('Биржа не вернула спотовые котировки');
   const map=new Map(tick.list.map(x=>[x.symbol,x]));
   const latest=Math.floor(now/60000)*60000-60000;
   const pending=assets.map(a=>a.n),results=[];
   // Small batches reduce connection pressure and rate limits on iPhone.
   for(let i=0;i<pending.length;i+=5){
     if(epoch!==marketEpoch||!marketTimer)return;
     const group=await Promise.all(pending.slice(i,i+5).map(async n=>{
       try{
         const symbol=n+'USDT',quote=B.ticker(map.get(symbol));
         const response=await B.request(R,'/v5/market/kline',{category:'spot',symbol,interval:1,limit:100});
         if(response.symbol!==symbol||response.category!=='spot')throw Error('Ответ относится к другой паре');
         const rows=B.normalizeCandles(response,60000,now);
         if(rows.length<61||rows.at(-1)[0]!==latest)throw Error('Недостаточно свежих закрытых свечей');
         return {n,h:rows.map(r=>r[4]),volumes:rows.map(r=>r[5]),...quote,bar:latest,fresh:true,error:''};
       }catch(e){return {n,h:[],fresh:false,error:errorText(e)};}
     }));
     results.push(...group);
   }
   if(epoch!==marketEpoch||!marketTimer)return;
   if(Date.now()-started>60000)throw Error('Обновление рынка заняло слишком много времени');
   assets=results;marketAt=started;
   const count=assets.filter(a=>a.fresh).length;
   $('feed').textContent=count+'/'+names.length+' · '+timeText(now)+' · '+(R==='global'?'Bybit Global':'Bybit EU');
   $('status').textContent=count===names.length?'LIVE · все пары получены':count?'LIVE · частичные данные, неполные пары исключены':'Нет доступных котировок';
 }catch(e){
   if(epoch!==marketEpoch)return;
   assets.forEach(a=>{a.fresh=false;a.error=errorText(e);});
   $('feed').textContent='Нет свежих данных';
   $('status').textContent=errorText(e);
 }finally{if(epoch===marketEpoch){marketBusy=false;renderMarket();}}
}
function renderMarket(){
 const fresh=a=>a.fresh&&Date.now()-marketAt<90000&&!!marketTimer;
 const m=$('market');m.replaceChildren();
 for(const a of assets){
   const b=document.createElement('button');b.type='button';b.className='tile'+($('pair').value===a.n?' active':'');
   const name=document.createElement('b');name.textContent=a.n+'/USDT';b.append(name);
   const sub=document.createElement('div');
   if(fresh(a)){
     const q=assess(a);sub.textContent=price(a.live)+' · LIVE';
     const detail=document.createElement('small');detail.textContent='Z '+fmt(q.z)+' · RSI '+fmt(q.r)+' · '+fmt(q.score)+'%';b.append(sub,detail);
   }else{sub.className='muted';sub.textContent=a.error||'Данные устарели';b.append(sub);}
   b.onclick=()=>{$('pair').value=a.n;renderMarket();};m.append(b);
 }
 const a=assets.find(a=>a.n===$('pair').value);
 const canvas=$('chart');if(!a||!fresh(a)){
   $('chartTitle').textContent='Нет свежих котировок · '+$('pair').value;
   $('agents').textContent='Анализ недоступен без свежих данных API.';
   canvas.getContext('2d')?.clearRect(0,0,canvas.width,canvas.height);renderRisk();return;
 }
 const q=assess(a);
 $('chartTitle').textContent=a.n+'/USDT · '+price(a.live);
 const agents=$('agents');agents.replaceChildren();
 const score=document.createElement('div');score.className='big';score.textContent=fmt(q.score)+'% · '+(q.eligible?'Сигнал анализа':'Ожидание');agents.append(score);
 for(let i=0;i<agentNames.length;i++){row(agents,[agentNames[i],q.tests[i]?'YES':'WAIT','×'+fmt(weights[i]),q.details[i]]);}
 row(agents,['Консенсус правил, не вероятность прибыли','Исполнение отключено']);
 draw(a);renderRisk();
}
function renderAccount(){
 const w=account?.wallet?.ok?account.wallet.data:null;
 const stamp=accountAt?timeText(accountAt):'—';
 const valid=!!credential&&!!w&&!accountPaused&&Date.now()-accountAt<90000;
 const a=w&&valid?w:null;
 $('stats').replaceChildren(
   tile('Unified · Equity (USD)',a&&a.equity!==null?'$'+fmt(a.equity):'—'),
   tile('Unified · Wallet (USD)',a&&a.wallet!==null?'$'+fmt(a.wallet):'—'),
   tile('Unified · Available (USD)',a&&a.available!==null?'$'+fmt(a.available):'—'),
   tile('Нереализ. деривативы (USD)',a&&a.unrealized!==null?'$'+fmt(a.unrealized):'—'),
   tile('USDT · Unified',a?displayAmount(a.assets.find(x=>x.coin==='USDT')?.wallet??null):'—'),
   tile('Получено',valid?stamp:'—')
 );
 function panel(id,field,paint){
   const el=$(id);el.replaceChildren();const f=account?.[field];
   if(!credential){el.textContent='Счёт не подключён';return;}
   if(accountPaused||!accountAt||Date.now()-accountAt>=90000){el.textContent='Нет актуального ответа';return;}
   if(!f?.ok){el.textContent=f?.error||'Нет ответа';return;}
   paint(el,f.data);
 }
 panel('positions','wallet',(el,x)=>{
   if(!x.assets.length){el.textContent='Биржа вернула пустой список активов';return;}
   for(const a of x.assets)row(el,[clean(a.coin),displayAmount(a.wallet),'USD '+fmt(a.usd),'заблок. '+displayAmount(a.locked),'займ '+displayAmount(a.borrow)]);
 });
 panel('funding','funding',(el,x)=>{
   if(!x.length){el.textContent='Биржа вернула пустой список Funding';return;}
   for(const a of x)row(el,[clean(a.coin),displayAmount(a.wallet),'переводимо '+displayAmount(a.transfer)]);
 });
 panel('orders','orders',(el,x)=>{
   if(!x.rows.length){el.textContent='Биржа вернула пустой список открытых спотовых ордеров';return;}
   for(const a of x.rows)row(el,[clean(a.symbol),clean(a.side),clean(a.orderStatus),'цена '+numberText(a.price),'кол-во '+numberText(a.qty)]);
   if(x.hasMore)row(el,['Первые 50; есть дополнительные записи на бирже']);
 });
 panel('log','fills',(el,x)=>{
   if(!x.rows.length){el.textContent='Биржа вернула пустой список исполнений за запрошенный период (по умолчанию API)';return;}
   for(const a of x.rows)row(el,[timeText(B.finite(a.execTime)),clean(a.symbol),clean(a.side),numberText(a.execQty)+' × '+numberText(a.execPrice),'комиссия '+numberText(a.execFee)]);
   if(x.hasMore)row(el,['Первые 50; есть дополнительные записи на бирже']);
 });
 setButtons();renderRisk();
}
function riskUpdate(w){
 if(w?.equity===null||!Number.isFinite(w?.equity)||w.equity<=0)return;
 const k=new Date().toISOString().slice(0,10);
 if(sessionDay!==k){sessionDay=k;dayStart=w.equity;}
 sessionPeak=sessionPeak===null?w.equity:Math.max(sessionPeak,w.equity);
}
function renderRisk(){
 const alerts=[];
 if(!credential||accountPaused||!account?.wallet?.ok||Date.now()-accountAt>=90000)alerts.push('Нет подтверждённых актуальных данных счёта.');
 else{
   const e=account.wallet.data.equity;
   if(Number.isFinite(e)&&sessionPeak>0&&dayStart>0){
     const dd=100*(1-e/sessionPeak),daily=100*(e/dayStart-1);
     alerts.push('Изменение equity от первого снимка UTC-суток '+fmt(daily)+'%; от максимума текущей сессии −'+fmt(Math.max(0,dd))+'%.');
     if(dd>=10||daily<=-3)alerts.push('ВНИМАНИЕ: порог изменения equity превышен.');
   }else alerts.push('Недостаточно данных equity для расчёта изменения.');
 }
 if(marketTimer&&Date.now()-marketAt<90000&&assets.some(a=>a.fresh&&a.h.length>=6&&a.h.at(-1)/a.h.at(-6)-1<=-.025))alerts.push('ВНИМАНИЕ: резкое снижение одной из отслеживаемых пар.');
 if(!marketTimer||Date.now()-marketAt>=90000||assets.some(a=>!a.fresh))alerts.push('Рынок: нет полного свежего покрытия.');
 alerts.push('READ ONLY — приложение не управляет средствами.');
 $('riskPanel').textContent=alerts.join('\n');
}
async function section(c,offset,path,params,parser){
 try{return {ok:true,data:parser(await B.request(c.region,path,params,c,offset))};}
 catch(e){return {ok:false,error:errorText(e)};}
}
async function refreshAccount(){
 if(!credential||accountBusy||document.hidden||accountPaused)return;
 const c=credential,epoch=accountEpoch;accountBusy=true;setButtons();
 $('accountStatus').textContent='Проверка ключа и запрос данных счёта…';
 try{
   const {offset,expiry}=await B.authorize(c);
   if(epoch!==accountEpoch||c!==credential||accountPaused)return;
   const [wallet,funding,orders,fills]=await Promise.all([
     section(c,offset,'/v5/account/wallet-balance',{accountType:'UNIFIED'},B.parseWallet),
     section(c,offset,'/v5/asset/transfer/query-account-coins-balance',{accountType:'FUND'},B.parseFunding),
     section(c,offset,'/v5/order/realtime',{category:'spot',openOnly:0,limit:50},B.parseList),
     section(c,offset,'/v5/execution/list',{category:'spot',limit:50},B.parseList)
   ]);
   if(epoch!==accountEpoch||c!==credential||accountPaused)return;
   account={wallet,funding,orders,fills};accountAt=Date.now();
   if(wallet.ok)riskUpdate(wallet.data);
   const ok=[wallet,funding,orders,fills].filter(x=>x.ok).length;
   $('accountStatus').textContent='Ключ подтверждён Bybit · только чтение. Получено разделов '+ok+'/4.'+(expiry!==null?' Осталось дней: '+expiry+'.':'')+(wallet.ok?' Unified получен.':' Unified: '+wallet.error)+(ok===4?'':' У отдельных разделов нет доступа или данных.');
 }catch(e){
   if(epoch!==accountEpoch||c!==credential||accountPaused)return;
   account=null;accountAt=0;
   $('accountStatus').textContent='Авторизация не подтверждена: '+errorText(e);
 }finally{if(epoch===accountEpoch&&c===credential){accountBusy=false;renderAccount();}}
}
async function connectAccount(){
 if(authBusy||credential||!$('keyFile').files?.length)return;
 const f=$('keyFile').files[0],R=region;
 authBusy=true;setButtons();$('accountStatus').textContent='Читаем файл только на iPhone…';
 let c=null;
 try{
   if(f.size>4096)throw Error('Файл ключей слишком большой');
   c=await B.importCredential(B.parseKeys(await f.text()),R);
   $('keyFile').value='';
   $('accountStatus').textContent='Проверяем права через официальный API Bybit…';
   await B.authorize(c);
   credential=c;accountPaused=false;
   try{if($('remember').checked){await B.save(c);$('mobileNote').textContent='Ключ Read-Only сохранён локально как CryptoKey. Приложение не отправляет ордера.';}else{await B.forget();$('mobileNote').textContent='Ключ действует только в текущем сеансе. Приложение не отправляет ордера.';}}
   catch{$('mobileNote').textContent='Браузер не сохранил ключ. Соединение возможно в этой сессии; при новом запуске потребуется импорт.';}
   $('accountStatus').textContent='Ключ подтверждён. Получение баланса…';
   startAccount();
 }catch(e){$('accountStatus').textContent='Не подключено: '+errorText(e);credential=null;clearAccount();}
 finally{$('keyFile').value='';authBusy=false;setButtons();}
}
async function removeKey(){
 if(authBusy)return;
 if(credential&&!confirm('Удалить сохранённый ключ из приложения на этом iPhone? На Bybit он не отзывается.'))return;
 authBusy=true;setButtons();stopAccount();credential=null;clearAccount();
 try{await B.forget();$('accountStatus').textContent='Ключ удалён с устройства. Счёт не подключён.';}
 catch{$('accountStatus').textContent='Не удалось удалить ключ из хранилища. Очистите данные сайта в iOS/Safari.';}
 finally{authBusy=false;setButtons();}
}
async function restore(){
 $('accountStatus').textContent='Проверка локального хранилища…';authBusy=true;setButtons();
 try{
   const c=await B.saved();
   if(c){credential=B.checkCredential(c);region=c.region;$('region').value=region;accountPaused=false;$('accountStatus').textContent='Сохранённый ключ. Проверяем подключение…';}
   else $('accountStatus').textContent='Счёт не подключён';
 }catch(e){$('accountStatus').textContent='Хранилище недоступно: '+errorText(e);}
 finally{initialized=true;authBusy=false;setButtons();clearMarkets();renderAccount();startMarket();if(credential)startAccount();}
}
$('keyFile').onchange=setButtons;$('connect').onclick=connectAccount;$('forget').onclick=removeKey;
$('refreshAccount').onclick=()=>{manualPause=false;startAccount();};
$('region').onchange=()=>{
 if(credential||authBusy)return;
 stopMarket();region=$('region').value;clearMarkets();clearHistory('Регион изменён. Загрузите историю заново.');startMarket();
};
$('checkNetwork').onclick=async()=>{
 const b=$('checkNetwork'),R=region;b.disabled=true;
 try{const c=await B.clock(R);if(region!==R)return;$('status').textContent='Публичный HTTPS Bybit доступен · '+timeText(c.time)+'. Это не проверка ключа.';}
 catch(e){if(region===R)$('status').textContent='Публичный API: '+errorText(e);}
 finally{b.disabled=false;}
};
$('start').onclick=()=>{manualPause=false;startMarket();startAccount();};
$('stop').onclick=$('kill').onclick=()=>{manualPause=true;stopMarket();stopAccount();};
$('pair').onchange=renderMarket;
window.addEventListener('resize',renderMarket);
document.addEventListener('visibilitychange',()=>{
 if(document.hidden){stopMarket('Приложение свёрнуто · пауза');stopAccount();}
 else if(!manualPause){startMarket();startAccount();}
});
window.addEventListener('pagehide',()=>{stopMarket();stopAccount();});
function csvCell(v){
 let s=String(v??'');if(/^[=+\-@\t\r]/.test(s))s="'"+s;
 return '"'+s.replaceAll('"','""')+'"';
}
$('export').onclick=()=>{
 if(!account?.fills?.ok||accountPaused||Date.now()-accountAt>=90000)return;
 const fields=['execTime','symbol','side','execPrice','execQty','execFee','execId','orderId'];
 const csv=[fields.join(','),...account.fills.data.rows.map(r=>fields.map(k=>csvCell(r[k])).join(','))].join('\n');
 const u=URL.createObjectURL(new Blob([csv],{type:'text/csv;charset=utf-8'})),a=document.createElement('a');a.href=u;a.download='bybit-spot-executions.csv';a.click();setTimeout(()=>URL.revokeObjectURL(u),1000);
};

function metrics(h){let a=h.slice(-20),p=a.at(-1),m=a.reduce((s,v)=>s+v,0)/20,d=Math.sqrt(a.reduce((s,v)=>s+(v-m)**2,0)/20),g=0,l=0;for(let i=h.length-14;i<h.length;i++){let x=h[i]-h[i-1];g+=Math.max(0,x);l+=Math.max(0,-x)}let r=g+l===0?50:100*g/(g+l),z=d?(p-m)/d:0,vol=d/m*100, votes=[z< -1.7,r<35,p<m-1.7*d,p>h.at(-2),vol<3,h.at(-2)<h.at(-3),p<m,vol>.1];return {p,m,d,r,z,vol,votes,score:votes.filter(Boolean).length}}
const agentNames=['TREND','MOMENTUM','RSI','RUBBER BAND','VOLUME','REVERSAL','VOLATILITY','LIQUIDITY'];
const baseWeights=[1,1,1.3,1.5,.8,1.2,1,1.2]; let weights=baseWeights.slice(), activeThreshold=75, activeZ=-1.7, activeRSI=35, candidate=null;
function assess(a){let m=metrics(a.h),h=a.h,v=a.volumes||[],avg=v.slice(-21,-1).reduce((x,y)=>x+y,0)/20,ratio=avg?v.at(-1)/avg:0,spread=a.bid>0&&a.ask>=a.bid?100*(a.ask-a.bid)/a.bid:Infinity;let tests=[m.p>h.at(-20)*.97,m.p>h.at(-2),m.r<activeRSI,m.z<activeZ,ratio>=1.2,m.p>h.at(-2)&&h.at(-2)<h.at(-3),m.vol>.1&&m.vol<3,spread<=.15];let details=[`20m ${fmt(100*(m.p/h.at(-20)-1))}%`,`Δ ${fmt(100*(m.p/h.at(-2)-1))}%`,`RSI ${fmt(m.r)}`,`Z ${fmt(m.z)}`,`Volume ×${fmt(ratio)}`,'Локальный минимум',`σ ${fmt(m.vol)}%`,`Spread ${fmt(spread)}%`];let score=100*tests.reduce((x,t,i)=>x+(t?weights[i]:0),0)/weights.reduce((x,y)=>x+y,0);return {...m,tests,details,score,spread,eligible:score>=activeThreshold&&tests[2]&&tests[3]&&tests[7]}}
function draw(a){let c=$('chart'),w=c.clientWidth||500,h=230;c.width=w*devicePixelRatio;c.height=h*devicePixelRatio;let x=c.getContext('2d');x.scale(devicePixelRatio,devicePixelRatio);let v=a.h.slice(-60),series=[v,[],[],[]];for(let i=a.h.length-v.length;i<a.h.length;i++){let q=i<19?{m:NaN,d:NaN}:metrics(a.h.slice(0,i+1));series[1].push(q.m);series[2].push(q.m+2*q.d);series[3].push(q.m-2*q.d)}let all=series.flat().filter(Number.isFinite),lo=Math.min(...all),hi=Math.max(...all);for(let j=0;j<5;j++){x.strokeStyle='#263549';x.beginPath();x.moveTo(0,j*55);x.lineTo(w,j*55);x.stroke()}series.forEach((s,k)=>{x.strokeStyle=['#55e2b2','#e7ba60','#6285ae','#6285ae'][k];x.beginPath();let started=false;s.forEach((p,i)=>{if(!Number.isFinite(p))return;let xx=i*w/(v.length-1),yy=10+(hi-p)/(hi-lo||1)*210;if(started)x.lineTo(xx,yy);else{x.moveTo(xx,yy);started=true}});x.stroke()})}



// Historical analysis only: indexed initial value 100, never account balance.
function backtest(rows,fee=.001,slip=.0005,spread=.001,threshold=activeThreshold){let cash=100,pos=null,peak=100,dd=0,halt=false,trades=[],curve=[100],agent=Array.from({length:8},()=>({yes:0,win:0,net:0}));const mark=p=>cash+(pos?pos.q*p:0);function close(p,t,reason){let net=pos.q*p*(1-slip)*(1-fee),pnl=net-pos.cost;cash+=net;trades.push({entry:pos.t,exit:t,pnl,reason});pos.tests.forEach((v,j)=>{if(v){agent[j].yes++;agent[j].win+=pnl>0?1:0;agent[j].net+=pnl}});pos=null}let pending=null;for(let i=21;i<rows.length;i++){let r=rows[i],o=+r[1],l=+r[3],c=+r[4],t=r[0];if(pos&&pending?.exit)close(o,t,pending.exit);if(!pos&&!halt&&pending?.buy){let cost=Math.min(cash,cash*.15,cash*.005/.024);if(cost>0){cash-=cost;let entry=o*(1+slip);pos={q:cost*(1-fee)/entry,cost,entry,t,i,tests:pending.tests}}}if(pos&&l<=pos.entry*.98)close(Math.min(o,pos.entry*.98),t,'STOP');let e=mark(c);peak=Math.max(peak,e);dd=Math.max(dd,1-e/peak);if(e<=peak*.9){if(pos)close(c,t,'RISK');halt=true}let h=rows.slice(Math.max(0,i-99),i+1),a=assess({h:h.map(r=>+r[4]),volumes:h.map(r=>+r[5]),bid:c,ask:c*(1+spread)});pending=pos?{exit:a.p>=a.m?'MEAN':i-pos.i>=60?'TIME':null}:{buy:!halt&&a.score>=threshold&&a.tests[2]&&a.tests[3]&&a.tests[7],tests:a.tests};curve.push(mark(c))}if(pos)close(+rows.at(-1)[4],rows.at(-1)[6],'END');curve.push(cash);peak=100;for(let e of curve){peak=Math.max(peak,e);dd=Math.max(dd,1-e/peak)}let gp=trades.reduce((s,t)=>s+Math.max(0,t.pnl),0),gl=trades.reduce((s,t)=>s+Math.max(0,-t.pnl),0);return {cash,dd,trades,curve,agent,pf:gl?gp/gl:gp?Infinity:null,wr:trades.length?trades.filter(t=>t.pnl>0).length/trades.length:null}}
function model(){return {weights:weights.slice(),threshold:activeThreshold,z:activeZ,rsi:activeRSI}}
function setModel(m){weights=m.weights.slice();activeThreshold=m.threshold;activeZ=m.z;activeRSI=m.rsi}
const baseline={weights:baseWeights,threshold:75,z:-1.7,rsi:35};
function evaluate(rows,m){let old=model();try{setModel(m);return backtest(rows)}finally{setModel(old)}}
function utility(r){return (r.cash/100-1)-2*r.dd}
function regime(rows){let h=rows.slice(-60).map(r=>+r[4]),m=metrics(h),change=h.at(-1)/h[0]-1;return m.vol>3?'HIGH VOLATILITY':change>.02?'UPTREND':change<-.02?'DOWNTREND':'RANGE'}
async function learn(){if(btBusy||learningBusy||!learningRows.length)return;learningBusy=true;let epoch=historyEpoch;let rows=learningRows.slice(),a=Math.floor(rows.length*.5),b=Math.floor(rows.length*.75),train=rows.slice(0,a),valid=rows.slice(a,b),test=rows.slice(b);candidate=null;$('learnApply').disabled=true;$('learnRun').disabled=true;$('btRun').disabled=true;try{let base=evaluate(train,baseline), learned=baseWeights.map((w,i)=>{let alt={...baseline,weights:baseWeights.map((x,j)=>j===i?0:x)},r=evaluate(train,alt);return Math.max(.5,Math.min(2,w*(1+Math.max(-.35,Math.min(.35,5*(utility(base)-utility(r)))))))});let models=[baseline];for(let threshold of [70,75,80])for(let z of [-1.5,-1.7,-2])models.push({weights:learned,threshold,z,rsi:35});let results=[];for(let m of models){if(epoch!==historyEpoch)return;let r=evaluate(valid,m);results.push({m,r});$('learnStatus').textContent='Проверено '+results.length+'/'+models.length;await new Promise(r=>setTimeout(r,0))}let eligible=results.filter(x=>x.r.trades.length>=10).sort((a,b)=>utility(b.r)-utility(a.r)),best=eligible[0];if(!best){$('learnStatus').textContent='Недостаточно сделок для выбора модели';return}if(epoch!==historyEpoch)return;let control=evaluate(test,best.m),ref=evaluate(test,baseline),pass=control.trades.length>=10&&control.cash>100&&control.dd<=.1&&utility(control)>utility(ref);candidate=pass?best.m:null;$('learnApply').disabled=!pass;$('learnStatus').textContent=pass?'Контроль пройден; доступно ручное применение':'Контроль не пройден; модель не применяется';$('learnResult').innerHTML='<p>Режим на конце истории: '+regime(rows)+'</p><table><tr><th>Агент</th><th>Вес базовый</th><th>Вес кандидата</th></tr>'+agentNames.map((n,i)=>`<tr><td>${n}</td><td>${fmt(baseWeights[i])}</td><td>${fmt(best.m.weights[i])}</td></tr>`).join('')+'</table><p>Порог '+best.m.threshold+'% · Z '+best.m.z+'</p>'+[['Validation',best.r],['Holdout candidate',control],['Holdout baseline',ref]].map(([n,r])=>`<p>${n}: ${fmt(r.cash-100)}% оценка · DD ${fmt(r.dd*100)}% · ${r.trades.length} сделок</p>`).join('');}catch(e){$('learnStatus').textContent='Ошибка: '+e.message}finally{learningBusy=false;$('learnRun').disabled=!learningRows.length;$('btRun').disabled=false}}

let learningRows=[],btBusy=false,learningBusy=false,historyEpoch=0;
function clearHistory(message){
 historyEpoch++;learningRows=[];candidate=null;$('btResult').replaceChildren();$('learnResult').replaceChildren();
 $('learnRun').disabled=true;$('learnApply').disabled=true;$('btStatus').textContent=message;
}
async function runBT(){
 if(btBusy||learningBusy)return;
 clearHistory('Получение исторических свечей Bybit…');
 btBusy=true;$('btRun').disabled=true;
 const epoch=historyEpoch,R=region;
 try{
   const symbol=$('btPair').value+'USDT',days=+$('btDays').value,interval=$('btInterval').value;
   if(!names.includes($('btPair').value)||![7,30,90].includes(days)||!['1m','5m'].includes(interval))throw Error('Неверные параметры истории');
   const ms=interval==='1m'?60000:300000;
   const {time:now}=await B.clock(R),end=Math.floor(now/ms)*ms,start=end-days*86400000;
   if((end-start)/ms>50000)throw Error('Для 90 дней выберите 5m — ограничение нагрузки iPhone');
   let rows=[];
   for(let cursor=start;cursor<end;){
     if(epoch!==historyEpoch)return;
     const until=Math.min(end,cursor+ms*1000);
     const r=await B.request(R,'/v5/market/kline',{category:'spot',symbol,interval:interval==='1m'?1:5,start:cursor,end:until-1,limit:1000});
     if(r.category!=='spot'||r.symbol!==symbol)throw Error('Неверная пара в ответе Bybit');
     const part=B.normalizeCandles(r,ms,now).filter(a=>a[0]>=cursor&&a[0]<until);
     if(part.length!==(until-cursor)/ms||part.some((a,i)=>a[0]!==cursor+i*ms))throw Error('Неполная история. Оценка не рассчитана.');
     rows.push(...part);cursor=until;
     if(epoch!==historyEpoch)return;
     $('btStatus').textContent='Получено '+rows.length+' закрытых свечей…';
     await new Promise(r=>setTimeout(r,150));
   }
   if(epoch!==historyEpoch)return;
   learningRows=rows;$('learnRun').disabled=false;
   const cut=Math.floor(rows.length*.7),sets=[['Первые 70%',rows.slice(0,cut)],['Последние 30% (контроль)',rows.slice(cut)]];
   const out=sets.map(([label,r])=>({label,...backtest(r)}));
   const el=$('btResult');el.replaceChildren();
   for(const x of out){
     const t=document.createElement('div');t.className='tile';
     const label=document.createElement('b');label.textContent=x.label;t.append(label);
     row(t,['Оценка доходности '+fmt(x.cash-100)+'%','Просадка '+fmt(x.dd*100)+'%']);
     row(t,['Исторические срабатывания '+x.trades.length,'Доля прибыльных по модели '+(x.wr===null?'—':fmt(x.wr*100)+'%')]);
     for(let i=0;i<agentNames.length;i++)row(t,[agentNames[i],'участие '+x.agent[i].yes,'положит. '+x.agent[i].win]);
     el.append(t);
   }
   $('btStatus').textContent=symbol+' · '+rows.length+' закрытых свечей · '+new Date(start).toISOString()+' — '+new Date(end).toISOString()+'. Историческая модель, не операции счёта.';
 }catch(e){if(epoch===historyEpoch){learningRows=[];$('learnRun').disabled=true;$('btResult').replaceChildren();$('btStatus').textContent='Ошибка: '+errorText(e);}}
 finally{btBusy=false;$('btRun').disabled=false;}
}
$('btRun').onclick=runBT;$('learnRun').onclick=learn;
const MODEL_KEY='crypto-core-34-analytic-model';
function validModel(m){return !!m&&Array.isArray(m.weights)&&m.weights.length===8&&m.weights.every(x=>typeof x==='number'&&Number.isFinite(x)&&x>=.5&&x<=2)&&[70,75,80].includes(m.threshold)&&[-1.5,-1.7,-2].includes(m.z)&&m.rsi===35;}
function storeModel(m){if(!validModel(m))return;setModel(m);try{localStorage.setItem(MODEL_KEY,JSON.stringify(m))}catch{}renderMarket();}
$('learnApply').onclick=()=>{if(!validModel(candidate)||learningBusy)return;storeModel(candidate);$('modelStatus').textContent='Адаптивная модель · '+activeThreshold+'% · Z '+activeZ;};
$('learnReset').onclick=()=>{if(learningBusy)return;storeModel(baseline);$('modelStatus').textContent='Базовая модель';};
try{
 // Do not load simulated balances, positions or journal from v3.1.
 const m=JSON.parse(localStorage.getItem(MODEL_KEY)||'null');
 if(validModel(m)){setModel(m);$('modelStatus').textContent='Сохранённая аналитическая модель';}
}catch{}
window.addEventListener('pageshow',e=>{if(e.persisted&&!manualPause){startMarket();startAccount();}});
if('serviceWorker' in navigator&&location.protocol==='https:')navigator.serviceWorker.register('./sw.js',{updateViaCache:'none'}).catch(()=>{});
renderMarket();renderAccount();restore();
