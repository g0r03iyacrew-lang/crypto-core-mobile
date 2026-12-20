'use strict';
(()=>{
const E=Engine36,M=Market36,$=id=>document.getElementById(id);
const symbols='BTC ETH SOL BNB XRP ADA DOGE AVAX LINK DOT LTC BCH UNI NEAR ATOM APT SUI FIL ARB OP'.split(' ').map(x=>x+'USDT');
const names={analog:'Исторические аналоги',logistic:'Логистическая модель',ensemble:'Ансамбль'};
const label=['Рост','Боковик','Снижение'],color=['up','neutral','down'],bar=['#5be3be','#f9ca7a','#ff8292'];
const store=(k,v)=>{try{localStorage.setItem(k,JSON.stringify(v))}catch{}},read=(k,def)=>{try{return JSON.parse(localStorage.getItem(k))??def}catch{return def}};
const num=(n,d=2)=>Number.isFinite(n)?n.toLocaleString('ru-RU',{maximumFractionDigits:d,minimumFractionDigits:0}):'—';
const pct=n=>Number.isFinite(n)?(n>0?'+':'')+n.toFixed(2)+'%':'—',price=n=>Number.isFinite(n)?num(n,n>=1000?2:n>=1?4:8):'—';
const stamp=t=>Number.isFinite(t)&&t>0?new Date(t).toLocaleTimeString('ru-RU',{hour:'2-digit',minute:'2-digit',second:'2-digit'}):'—';
const date=t=>new Date(t).toLocaleString('ru-RU',{month:'short',day:'numeric',hour:'2-digit',minute:'2-digit'});
const pair=s=>s.replace(/USDT$/,'/USDT'),htext=h=>h>=60?h/60+' ч':h+' мин';
const el=(tag,cls,txt)=>{const a=document.createElement(tag);if(cls)a.className=cls;if(txt!==undefined)a.textContent=txt;return a};
const set=(id,...nodes)=>$(id).replaceChildren(...nodes.map(n=>typeof n==='string'?document.createTextNode(n):n));
const node=(tag,cls,t)=>el(tag,cls,t);
function metric(k,v){const d=el('div','metric');d.append(el('div','label',k),el('div','value',v));return d}
function line(k,v,sub){const d=el('div','line'),l=el('div');l.append(el('b','',k));if(sub)l.append(el('small','',sub));d.append(l,el('b','',v));return d}
function grid(...children){const d=el('div','metric-grid');d.append(...children);return d}
function trend(n){return n>0?'up':n<0?'down':'neutral'}
let saved=read('cc36-prefs',{});if(!saved||typeof saved!=='object')saved={};
let source=Object.hasOwn(M.SOURCES,saved.source)?saved.source:'global',symbol=symbols.includes(saved.symbol)?saved.symbol:'BTCUSDT',horizon=[15,30,60,240].includes(saved.horizon)?saved.horizon:15,frame=1;
let favorites=new Set((Array.isArray(saved.favorites)?saved.favorites:[]).filter(s=>symbols.includes(s)));if(!favorites.size){const old=read('crypto-core-favorites-v35',[]);if(Array.isArray(old))for(const s of old)if(symbols.includes(s+'USDT'))favorites.add(s+'USDT')}
let auto=saved.auto!==false,onlyFav=false,active='analysis',market={},depth=null,rows=[],forecast=null,expectedAnchor=0,forecastError='',marketError='',progress='',serverOffset=0,clockAt=0,timer=null,freshTimer=null,seq=0,job=null,pollCtrl=null,pollBusy=false,worker=null,workerToken=0;
const cache=new Map();
let journal=read('cc36-journal',[]);if(!Array.isArray(journal))journal=[];journal=journal.filter(x=>x&&Object.hasOwn(M.SOURCES,x.source)&&symbols.includes(x.symbol)&&[15,30,60,240].includes(x.horizon)&&Number.isFinite(x.anchor)&&x.reference>0&&Array.isArray(x.p)&&x.p.length===3&&x.p.every(n=>Number.isFinite(n)&&n>=0&&n<=1)).slice(-200);
function prefs(){store('cc36-prefs',{source,symbol,horizon,favorites:[...favorites],auto})}
function dbkey(){return source+':'+symbol}
function retain(r){cache.delete(dbkey());cache.set(dbkey(),r);while(cache.size>3)cache.delete(cache.keys().next().value)}
function now(){return Date.now()+serverOffset}
function freshTicker(t){return t&&Date.now()-t.at<=90000&&t.at-Date.now()<=120000}
function freshDepth(){return depth&&Math.abs(Date.now()-depth.ts)<=90000}
function currentForecast(){return forecast&&forecast.anchor===expectedAnchor&&clockAt&&Date.now()-clockAt<90000&&forecast.anchor+E.STEP+5000>now()}
function status(txt,style=''){ $('status').textContent=txt;$('status').className='statusline '+style; }
function forecastMessage(txt){progress=txt;$('progress').textContent=txt}
function setButtons(){for(const b of document.querySelectorAll('[data-h]'))b.setAttribute('aria-pressed',String(+b.dataset.h===horizon));for(const b of document.querySelectorAll('[data-frame]'))b.setAttribute('aria-pressed',String(+b.dataset.frame===frame));$('favorite').setAttribute('aria-pressed',String(favorites.has(symbol)));$('favorite').textContent=favorites.has(symbol)?'★':'☆';$('onlyFav').setAttribute('aria-pressed',String(onlyFav));$('calculate').disabled=!!job||!!worker;$('calculate').textContent=job||worker?'Расчёт…':'Рассчитать прогноз';$('refresh').disabled=pollBusy}
function renderHeader(){const t=market[symbol];$('asset').textContent=pair(symbol);$('venue').textContent=M.SOURCES[source].name+' · Spot';$('price').textContent=freshTicker(t)?price(t.price):'—';$('priceTime').textContent=freshTicker(t)?'Котировка '+stamp(t.at):'Нет свежей котировки';$('change').textContent=freshTicker(t)?pct(t.change):'—';$('change').className='change '+(freshTicker(t)?trend(t.change):'');if(marketError)status(marketError,'err');else if(Object.values(market).some(freshTicker))status('Публичный рынок · '+M.SOURCES[source].name+' · '+stamp(Math.max(...Object.values(market).filter(freshTicker).map(x=>x.at))),'ok');else status('Нет свежих котировок','err');}
function roundedShares(p){const values=p.map(v=>v*100),out=values.map(Math.floor),order=values.map((v,i)=>i).sort((a,b)=>(values[b]-out[b])-(values[a]-out[a])||a-b);for(let n=100-out.reduce((s,v)=>s+v,0),i=0;i<n;i++)out[order[i]]++;return out;}
function probabilities(p){const d=el('div'),rounded=roundedShares(p);p.forEach((v,i)=>{const row=el('div','probrow'),tr=el('div','track'),fill=el('i');fill.style.width=(v*100)+'%';fill.style.background=bar[i];tr.append(fill);row.append(el('span',color[i],label[i]),tr,el('b','',rounded[i]+'%'));d.append(row)});return d}
function renderForecast(){
 $('forecastFresh').textContent=currentForecast()?'Свеча '+stamp(forecast.anchor):'Нет свежего расчёта';
 if(!currentForecast()){set('forecastResult',el('div','headline neutral',forecastError?'Прогноз недоступен':'Ожидание расчёта'),el('p','muted',forecastError||'Нужны свежие закрытые свечи и контроль качества модели.'));$('progress').textContent=progress;return;}
 const r=forecast.results.find(x=>x.horizon===horizon),title=r.usable?label[E.winner(r.p)]+' — ведущий сценарий':'Нет подтверждённого направления';
 const list=[el('div','headline '+(r.usable?color[E.winner(r.p)]:'neutral'),title),el('p','muted',r.usable?names[r.model]+' · контроль пройден · к '+stamp(forecast.anchor+horizon*60000):r.reason.join(' · '))];
 list.push(el('div','smalltitle',r.usable?'Оценка сценариев модели':'Историческая частота (не прогноз)'),probabilities(r.usable?r.p:r.base),el('p','hint','Рост / снижение: изменение более ±'+num(r.band,2)+'%; иначе боковик. От закрытия '+price(forecast.reference)+' USDT.'));
 const range=r.usable?r.range:r.baselineRange,d=el('div','range');
 d.append(el('div','smalltitle',r.usable?'Диапазон исторических аналогов P20–P80':'Исторический диапазон обучения P20–P80'),el('div','number',pct(range[0])+' … '+pct(range[1])));
 if(r.usable)d.append(el('p','muted',price(forecast.reference*(1+range[0]/100))+' — '+price(forecast.reference*(1+range[1]/100))+' USDT при повторении аналогов'));
 d.append(el('p','hint','Не гарантированный диапазон и не торговая цель.'));list.push(d);set('forecastResult',...list);$('progress').textContent=progress;
}
function renderContext(){
 if(rows.length<E.WARM+1){set('context','Нет достаточной истории');$('contextStamp').textContent='—';return;}
 try{
 const c=E.context(rows);$('contextStamp').textContent='Свеча '+stamp(c.anchor)+(c.anchor===expectedAnchor?'':' · история');
 const tiles=grid(metric('RSI 14 · 5 мин',num(c.rsi,1)),metric('ATR 14 · 5 мин',num(c.atr,3)+'%'),metric('Объём / средний',num(c.volRatio,2)+'×'),metric('Режим',c.regime));
 const tfs=c.timeframes.map((t,i)=>{const a=line(['1 час','4 часа','24 часа'][i]+' · изменение',pct(t.change),'Мин '+price(t.low)+' · макс '+price(t.high));a.lastChild.className=trend(t.change);return a});
 set('context',tiles,...tfs,el('p','hint','Минимумы и максимумы — наблюдавшиеся уровни, не предсказанные цели.'));
 }catch{set('context','История повреждена');}
}
function renderDepth(){if(!freshDepth()){set('depth','Нет свежего снимка стакана');$('depthTime').textContent='—';return;}
 const d=depth;$('depthTime').textContent=stamp(d.ts);const b=el('div','depthbar'),f=el('i');f.style.width=((d.imbalance??0)*100)+'%';b.append(f);
 const a=[grid(metric('Лучший bid',price(d.bid)),metric('Лучший ask',price(d.ask)),metric('Спред',d.spread>0&&d.spread<.0001?'<0,0001%':num(d.spread,4)+'%'),metric('Объём ±0,5%',num(d.bs+d.as,0)+' USDT'))];
 if(d.imbalance!==null)a.push(b,line('Покупки / продажи',Math.round(d.imbalance*100)+'% / '+Math.round((1-d.imbalance)*100)+'%','По видимым заявкам; до 50 уровней на сторону'));
 set('depth',...a);
}
function renderMarket(){const all=symbols.map(s=>({s,t:freshTicker(market[s])?market[s]:null}));const have=all.filter(a=>a.t&&Number.isFinite(a.t.change)),up=have.filter(a=>a.t.change>0).length,down=have.filter(a=>a.t.change<0).length;
 set('breadth',have.length?grid(metric('Растут',String(up)),metric('Снижаются',String(down)),metric('Без изменения',String(have.length-up-down)),metric('Свежие пары',have.length+' / '+symbols.length)):'Нет свежих котировок');
 const query=$('search').value.toUpperCase().replace(/[^A-Z0-9]/g,''),sort=$('sort').value;let shown=all.filter(o=>(!onlyFav||favorites.has(o.s))&&o.s.includes(query));
 shown.sort((a,b)=>a.t&&!b.t?-1:!a.t&&b.t?1:sort==='name'?a.s.localeCompare(b.s):((sort==='volume'?b.t?.volume:Math.abs(b.t?.change))||0)-((sort==='volume'?a.t?.volume:Math.abs(a.t?.change))||0));
 $('marketCount').textContent=shown.length+' / '+symbols.length+' пар';
 const list=shown.map(({s,t})=>{const b=el('button','marketrow'),l=el('div'),r=el('div','right');l.append(el('span','coin',pair(s)+(favorites.has(s)?' ★':'')),el('small','',t?'Оборот '+num(t.volume,0)+' USDT':'Нет котировки'));r.append(el('b','',t?price(t.price):'—'),el('span','pct '+(t?trend(t.change):''),t?pct(t.change):'—'));b.append(l,r);b.onclick=()=>{selectPair(s);navigate('analysis')};return b});set('marketList',...(list.length?list:[el('p','muted','Нет подходящих пар')]));
}
function renderValidation(){
 $('testPair').textContent=pair(symbol)+' · '+M.SOURCES[source].name;
 if(!currentForecast()){set('validationResult','Нет свежего расчёта.');}else{
 const result=forecast.results.map(r=>{const box=el('div','valrow'),head=el('div','head');head.append(el('b','',htext(r.horizon)+' · '+names[r.model]),el('span','verdict '+(r.usable?'up':'neutral'),r.usable?'Допущен':'Воздержание'));const nums=el('div','numbers');for(const [k,v] of [['Brier модели',r.holdout[r.model]],['Brier базы',r.holdout.base]]){const d=el('div','muted',k);d.append(el('b','',v.toFixed(3)));nums.append(d)}
 box.append(head,el('p','',r.trainCount+' обучение · '+r.tuneCount+' настройка · '+r.testCount+' контроль'),nums,el('p','', 'Верные классы: '+num(r.accuracy*100,1)+'% · база '+num(r.baseAccuracy*100,1)+'%. Разница Brier '+(r.edge>0?'+':'')+r.edge.toFixed(3)+'.'),el('p','',r.usable?'Все критерии пройдены':r.reason.join(' · ')));return box});set('validationResult',el('p','hint',forecast.count.toLocaleString('ru-RU')+' свечей · '+date(forecast.first)+' — '+date(forecast.anchor)),...result);}
 const done=journal.filter(x=>x.outcome&&typeof x.outcome.hit==='boolean'),recent=journal.slice(-12).reverse();
 const items=recent.map(x=>line(pair(x.symbol)+' · '+htext(x.horizon),x.outcome?(x.outcome.hit?'✓ ':'✕ ')+label[x.outcome.actual]+' '+pct(x.outcome.actualReturn):'Ожидает факта',M.SOURCES[x.source].name+' · '+date(x.anchor)+' · ожидалось: '+label[E.winner(x.p)]));
 set('journal',...(journal.length?[grid(metric('Проверено',done.length+' / '+journal.length),metric('Верный класс',done.length?num(100*done.filter(x=>x.outcome.hit).length/done.length,1)+'%':'—'),metric('Средний Brier',done.length?num(done.reduce((a,x)=>a+x.outcome.brier,0)/done.length,3):'—')),...items]:[el('p','muted','Нет допущенных прогнозов')]));
}
function settleJournal(){if(!rows.length)return;let dirty=false;for(const j of journal){if(!j.outcome&&j.source===source&&j.symbol===symbol){const result=E.settle(j,rows);if(result){j.outcome=result;dirty=true}}}if(dirty)store('cc36-journal',journal)}
function record(f){settleJournal();for(const r of f.results)if(r.usable&&!journal.some(x=>x.source===source&&x.symbol===symbol&&x.anchor===f.anchor&&x.horizon===r.horizon)){journal.push({source,symbol,anchor:f.anchor,reference:f.reference,horizon:r.horizon,p:r.p,model:r.model});}journal=journal.slice(-200);store('cc36-journal',journal)}
function aggregates(r,n){if(n===1)return r.slice(-90);const map=new Map(),step=n*E.STEP;for(const a of r.slice(-1100)){const t=Math.floor(a[0]/step)*step;let x=map.get(t);if(!x){x={a:[t,a[1],a[2],a[3],a[4],a[5]],c:1};map.set(t,x)}else{x.a[2]=Math.max(x.a[2],a[2]);x.a[3]=Math.min(x.a[3],a[3]);x.a[4]=a[4];x.a[5]+=a[5];x.c++}}return [...map.values()].filter(x=>x.c===n).map(x=>x.a).slice(-90)}
function renderChart(){
 if(active!=='analysis')return;
 const cv=$('chart'),rect=cv.getBoundingClientRect();if(rect.width<10)return;const dpr=Math.min(devicePixelRatio||1,2),w=rect.width,h=rect.height;cv.width=Math.round(w*dpr);cv.height=Math.round(h*dpr);const c=cv.getContext('2d');c.scale(dpr,dpr);c.clearRect(0,0,w,h);
 const a=aggregates(rows,frame);if(!a.length){c.fillStyle='#a8b4c6';c.font='14px sans-serif';c.fillText('Нет закрытых свечей',12,40);$('chartInfo').textContent='Нет истории';$('chartStamp').textContent='—';return;}
 const lo=Math.min(...a.map(x=>x[3])),hi=Math.max(...a.map(x=>x[2])),pad=Math.max((hi-lo)*.08,hi*.0002),min=lo-pad,max=hi+pad,xw=w-65,top=8,bottom=h-23,step=xw/a.length,y=p=>top+(max-p)/(max-min)*(bottom-top);
 c.font='10px sans-serif';c.textAlign='left';for(let i=0;i<5;i++){const p=max-(max-min)*i/4,yy=y(p);c.strokeStyle='#303b49';c.beginPath();c.moveTo(0,yy);c.lineTo(xw,yy);c.stroke();c.fillStyle='#a8b4c6';c.fillText(price(p),xw+4,yy+4)}
 a.forEach((r,i)=>{const x=(i+.5)*step,col=r[4]>=r[1]?'#5be3be':'#ff8292',y1=y(r[1]),y2=y(r[4]);c.strokeStyle=col;c.fillStyle=col;c.beginPath();c.moveTo(x,y(r[2]));c.lineTo(x,y(r[3]));c.stroke();c.fillRect(x-Math.max(1,step*.31),Math.min(y1,y2),Math.max(1,step*.62),Math.max(1,Math.abs(y1-y2)))});
 c.fillStyle='#a8b4c6';c.fillText(stamp(a[0][0]).slice(0,5),0,h-4);c.textAlign='right';c.fillText(stamp(a.at(-1)[0]+frame*E.STEP).slice(0,5),xw,h-4);$('chartInfo').textContent='Мин '+price(lo)+' · Макс '+price(hi);$('chartStamp').textContent='Закр. '+stamp(a.at(-1)[0]+frame*E.STEP)+(rows.at(-1)?.[0]+E.STEP===expectedAnchor?'':' · история');
}
function render(){renderHeader();renderForecast();renderContext();renderChart();renderDepth();renderMarket();renderValidation();setButtons()}
function navigate(id){active=id;for(const p of document.querySelectorAll('.page'))p.hidden=p.id!==id;for(const b of document.querySelectorAll('nav [data-nav]')){if(b.dataset.nav===id)b.setAttribute('aria-current','page');else b.removeAttribute('aria-current')}window.scrollTo(0,0);if(id==='analysis')requestAnimationFrame(renderChart);if(id==='validation')renderValidation()}
function stopWorker(){if(worker){worker.terminate();worker=null;}workerToken++;}
function cancel(){seq++;pollCtrl?.abort();pollCtrl=null;pollBusy=false;job?.controller.abort();job=null;stopWorker();}
function selectPair(s){if(!symbols.includes(s)||s===symbol)return;symbol=s;$('pair').value=s;prefs();reset();}
function reset(){cancel();market={};depth=null;rows=cache.get(dbkey())||[];forecast=null;forecastError='';marketError='';expectedAnchor=0;clockAt=0;progress='';render();if(!document.hidden)poll(true);}
function compute(r,epoch){
 stopWorker();const token=++workerToken;forecastError='';forecastMessage('Сравниваем модели в фоновом вычислении…');
 try{worker=new Worker('worker-v36.js')}catch{forecastError='Вычислительный модуль недоступен в браузере';forecastMessage('');render();return;}
 worker.onmessage=e=>{if(token!==workerToken||epoch!==seq)return;const msg=e.data;if(msg.token!==token)return;if(msg.horizon){forecastMessage('Проверка горизонта '+htext(msg.horizon)+'…');return}
  stopWorker();if(msg.error){forecastError=msg.error;forecastMessage('');}else if(msg.result?.anchor===expectedAnchor&&!document.hidden){forecast=msg.result;forecastError='';if(currentForecast())record(forecast);forecastMessage('Проверено '+msg.result.count.toLocaleString('ru-RU')+' свечей');}else{forecastError='Появилась новая свеча. Ожидается следующий расчёт.';forecastMessage('')}render();
 };worker.onerror=()=>{if(token!==workerToken||epoch!==seq)return;stopWorker();forecastError='Ошибка вычислительного модуля';forecastMessage('');render()};worker.postMessage({token,rows:r});setButtons();
}
async function loadHistory(anchor,epoch){
 if(job||worker||document.hidden)return;const controller=new AbortController(),j={controller,anchor};job=j;const api=M.make(source),s=symbol;forecastError='';setButtons();
 try{
  let previous=cache.get(dbkey())||[];
  if(previous.length<E.WARM+1){forecastMessage('Загружаем свежие свечи…');const recent=await api.history(s,anchor,360,previous,controller.signal);if(epoch!==seq)return;E.validate(recent,360);rows=recent;retain(recent);previous=recent;settleJournal();render();}
  forecastMessage('История: '+Math.min(previous.length,E.N).toLocaleString('ru-RU')+' / '+E.N.toLocaleString('ru-RU')+' свечей');
  const r=await api.history(s,anchor,E.N,previous,controller.signal,(n,total)=>{if(epoch===seq&&job===j)forecastMessage('История: '+n.toLocaleString('ru-RU')+' / '+total.toLocaleString('ru-RU')+' свечей')});
  if(epoch!==seq||job!==j)return;E.validate(r);rows=r;retain(r);settleJournal();render();
  if(anchor===expectedAnchor&&!document.hidden)compute(r,epoch);
 }catch(e){if(epoch===seq&&job===j){forecastError=e.message||'Ошибка загрузки истории';forecastMessage('');}}
 finally{if(job===j){job=null;render();}}
}
async function poll(manual=false){
 if(document.hidden||pollBusy)return;const epoch=seq,api=M.make(source),s=symbol,ctrl=new AbortController();pollCtrl=ctrl;pollBusy=true;setButtons();
 if(!Object.values(market).some(freshTicker))status('Запрашиваем '+M.SOURCES[source].name+'…');
 try{
  const [a,b,c]=await Promise.allSettled([api.tickers(symbols,ctrl.signal),api.depth(s,ctrl.signal),api.time(ctrl.signal)]);
  if(epoch!==seq||document.hidden)return;
  if(a.status==='fulfilled'){market=a.value;marketError=''}else{marketError=a.reason.message||'Котировки недоступны';market={}}
  depth=b.status==='fulfilled'?b.value:null;
  if(c.status==='fulfilled'){clockAt=Date.now();serverOffset=c.value-clockAt;const anchor=Math.floor((c.value-5000)/E.STEP)*E.STEP;expectedAnchor=anchor;
   if(worker&&forecast?.anchor!==anchor&&rows.at(-1)?.[0]+E.STEP!==anchor)stopWorker();
   if(!job&&!worker&&(manual||auto)&&(!forecast||forecast.anchor!==anchor||manual&&forecastError))loadHistory(anchor,epoch);
  }else{clockAt=0;forecastError=c.reason.message||'Время биржи недоступно';forecastMessage('');}
  render();
 }finally{if(epoch===seq){pollBusy=false;pollCtrl=null;setButtons();}}
}
function schedule(){clearInterval(timer);clearInterval(freshTimer);timer=null;freshTimer=null;if(!document.hidden){if(auto)timer=setInterval(()=>poll(),20000);freshTimer=setInterval(()=>{renderHeader();renderForecast();renderDepth();if(active==='validation')renderValidation();if(active==='market')renderMarket()},5000)}}
for(const s of symbols)$('pair').append(new Option(pair(s),s));$('source').value=source;$('pair').value=symbol;$('auto').checked=auto;
$('source').onchange=()=>{if(Object.hasOwn(M.SOURCES,$('source').value)){source=$('source').value;prefs();reset();}};
$('pair').onchange=()=>selectPair($('pair').value);
$('favorite').onclick=()=>{if(favorites.has(symbol))favorites.delete(symbol);else favorites.add(symbol);prefs();renderMarket();setButtons()};
$('onlyFav').onclick=()=>{onlyFav=!onlyFav;renderMarket();setButtons()};$('search').oninput=renderMarket;$('sort').onchange=renderMarket;
for(const b of document.querySelectorAll('[data-nav]'))b.onclick=()=>navigate(b.dataset.nav);
for(const b of document.querySelectorAll('[data-h]'))b.onclick=()=>{horizon=+b.dataset.h;prefs();renderForecast();setButtons()};
for(const b of document.querySelectorAll('[data-frame]'))b.onclick=()=>{frame=+b.dataset.frame;renderChart();setButtons()};
$('refresh').onclick=()=>poll(true);
$('calculate').onclick=()=>{if(expectedAnchor&&clockAt&&Date.now()-clockAt<90000&&expectedAnchor+E.STEP+5000>now()&&!job&&!worker)loadHistory(expectedAnchor,seq);else poll(true)};
$('auto').onchange=()=>{auto=$('auto').checked;prefs();schedule();if(auto)poll(true)};
$('clearJournal').onclick=()=>{if(confirm('Очистить локальный журнал прогнозов?')){journal=[];store('cc36-journal',journal);renderValidation()}};
$('removeKeys').onclick=()=>{if(!confirm('Удалить старые сохранённые ключи из этого приложения?'))return;try{const req=indexedDB.deleteDatabase('crypto-core-readonly-v34');req.onsuccess=()=>{$('removeStatus').textContent='Старое локальное хранилище удалено. Отзовите ключ на бирже, если он ещё действует.'};req.onerror=()=>{$('removeStatus').textContent='Не удалось удалить хранилище. Очистите данные сайта в Safari.'};req.onblocked=()=>{$('removeStatus').textContent='Закройте другие окна CRYPTO CORE и повторите.'};}catch{$('removeStatus').textContent='Хранилище недоступно.'}};
document.addEventListener('visibilitychange',()=>{if(document.hidden){clearInterval(timer);clearInterval(freshTimer);cancel();clockAt=0;forecastMessage('Мониторинг приостановлен.');}else{forecastMessage('');render();schedule();poll(true)}});
window.addEventListener('resize',renderChart);
if('serviceWorker'in navigator)navigator.serviceWorker.register('sw.js').catch(()=>{});
render();schedule();if(!document.hidden)poll(true);
})();
