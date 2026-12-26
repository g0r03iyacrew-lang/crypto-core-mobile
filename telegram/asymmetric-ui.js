'use strict';
(()=>{
 const $=id=>document.getElementById(id);
 const tg=window.Telegram?.WebApp;
 const names={
  random:['Контроль','Пять случайных окон из десяти, без ценового сигнала.'],
  reversal:['Возврат в диапазон','Закрытие внутри нижней пятой части диапазона.'],
  breakout:['Пробой вверх','Свеча закрылась выше максимума предыдущих 48 свечей.'],
  sweep:['Ложный пробой','Прокол нижней границы и закрытие внутри диапазона.'],
  hybrid:['Пробой и объём','Ложный пробой снизу с объёмом от 1,5 среднего.']
 };
 const events={sweep_lower:'Возврат снизу',sweep_upper:'Возврат сверху',sweep_both:'Обе границы',breakout_up:'Пробой вверх',breakout_down:'Пробой вниз',inside:'В диапазоне'};
 const decisions={open:'Вход',skip:'Нет сигнала',missing:'Не хватает данных',correlated:'Высокая корреляция',duplicate:'Пара уже открыта',limit:'Лимит позиций'};
 const holds={scalp:'30 мин',day:'4 ч',swing:'24 ч',position:'72 ч'};
 const reasons={stop:'Стоп',take:'Цель',time:'По времени'};
 const venue={global:'Bybit Global',eu:'Bybit EU',binance:'Binance'};
 const errors={book:'Стакан недоступен',depth:'Недостаточно заявок',clock:'Нет времени биржи',history:'История неполная',correlation:'Нет корреляции',window:'Окно истекло'};
 const money=(x,d=2)=>Number.isFinite(x)?x.toLocaleString('ru-RU',{minimumFractionDigits:d,maximumFractionDigits:d}):'—';
 const signed=x=>Number.isFinite(x)?(x>0?'+':'')+money(x):'—';
 const price=x=>Number.isFinite(x)?x.toLocaleString('ru-RU',{maximumSignificantDigits:7}):'—';
 const time=(ts,short=false)=>ts?new Date(ts).toLocaleString('ru-RU',{timeZone:'UTC',hour:'2-digit',minute:'2-digit',...(short?{}:{day:'2-digit',month:'short'})}):'—';
 const coin=s=>s.replace(/USDT$/,'');
 const tone=x=>x>0?'al-plus':x<0?'al-minus':'';
 const el=(tag,txt='',cls='')=>{const e=document.createElement(tag);e.className=cls;e.textContent=txt;return e;};
 function row(root,title,value,cls=''){
  const r=el('div','','al-row');r.append(el('span',title),el('b',value,cls));root.append(r);
 }
 function fold(parent,key,title,cls=''){
  const d=el('details','',cls);d.dataset.fold=key;
  const summary=el('summary');summary.append(typeof title==='string'?el('span',title):title);
  d.append(summary);parent.append(d);return d;
 }
 function stat(root,title,value,cls=''){
  const v=el('div');v.append(el('span',title),el('b',value,cls));root.append(v);
 }
 function account(root,id,a,i){
  const summary=el('div','','al-identity');
  const label=el('div');label.append(el('b',names[id][0]),el('small','Открыто '+a.positions.length+' · Закрыто '+a.closed));
  const amount=el('div','','al-end');
  amount.append(el('b',money(a.equity)),el('small',a.equity==null?'Нет оценки':signed(a.equity-1000),tone(a.equity-1000)));
  summary.append(el('span','ABCDE'[i],'al-index'),label,amount);
  const d=fold(root,id,summary,'al-account');
  d.append(el('p',names[id][1]));
  row(d,'Свободно',money(a.cash));row(d,'Закрытые сделки',signed(a.net),tone(a.net));
  row(d,'Открытые позиции',signed(a.unrealized),tone(a.unrealized));
  row(d,'Комиссии',money(a.fees,3));row(d,'Макс. просадка',money(a.dd,3)+'%');
  row(d,'Доля прибыльных',a.winRate==null?'—':money(a.winRate*100,1)+'%');
  row(d,'Среднее на сделку',signed(a.expectancy));row(d,'Пропуски по корреляции',String(a.corrBlocks));
  for(const p of a.positions){
   const b=el('div','','al-item');row(b,coin(p.symbol)+' · вход '+price(p.entry),a.equity==null?'—':signed(p.mark-p.cost));
   b.append(el('small',time(p.opened)+' → '+time(p.expires)+' UTC · '+money(p.cost)+' USDT'));
   d.append(b);
  }
  if(a.trades.length){
   const past=fold(d,id+'-past','Последние закрытия · '+a.trades.length);
   for(const t of a.trades.slice().reverse()){
    const b=el('div','','al-item');
    row(b,coin(t.symbol)+' · '+reasons[t.reason],signed(t.pnl),tone(t.pnl));
    b.append(el('small',time(t.opened)+' → '+time(t.at)+' UTC'),el('small',price(t.entry)+' → '+price(t.exit)+' · комиссии '+money(t.fees,3)));
    past.append(b);
   }
  }
 }
 function render(r){
  const root=$('alReport');
  const expanded=new Set([...root.querySelectorAll('details[open]')].map(x=>x.dataset.fold));
  const focused=document.activeElement?.closest?.('details')?.dataset.fold;
  root.replaceChildren();
  $('alToggle').hidden=!r?.exists;
  $('alSetup').hidden=!!r?.exists;
  if(!r?.exists){
   $('alState').textContent='Нет связи';
   $('alStatus').textContent=r?'Для запуска создайте серверный счёт ниже.':'Лаборатория доступна владельцу в Telegram.';
   return;
  }
  const ac=Object.values(r.accounts),open=ac.reduce((v,a)=>v+a.positions.length,0);
  const equity=ac.every(a=>a.equity!=null)?ac.reduce((v,a)=>v+a.equity,0):null;
  const net=ac.reduce((v,a)=>v+a.net,0),closed=ac.reduce((v,a)=>v+a.closed,0);
  const lag=r.enabled&&(!r.lastAttempt||r.at-r.lastAttempt>(open?180000:1050000));
  $('alToggle').textContent=r.enabled?'Пауза входов':'Запустить тест';
  $('alToggle').className=r.enabled?'':'primary';
  $('alState').textContent=r.enabled?(lag?'Ждём проверку':'Входы включены'):(open?'Только выходы':'Пауза');
  $('alStatus').textContent=venue[r.source]+' · '+(r.lastAttempt?'Проверка '+time(r.lastAttempt)+' UTC':'Ожидаем первый цикл');
  const hero=el('div','','al-hero');
  hero.append(el('small','Сумма пяти счетов · USDT'),el('strong',money(equity)));
  const grid=el('div','','al-grid');
  stat(grid,'Закрытый P/L',signed(net),tone(net));stat(grid,'Открыто',open);stat(grid,'Закрыто',closed);
  hero.append(grid);root.append(hero);
  if(equity==null)root.append(el('p','Есть позиции без свежей цены. Общая оценка временно скрыта.','al-warning'));
  if(r.issues.length)root.append(el('p',r.issues.map(x=>{const [key,s]=x.split(':');return errors[key]+' · '+coin(s);}).join(' / '),'al-warning'));
  if(r.legacy)root.append(el('p','Ранние сделки учтены в балансе. Просадка, комиссии и журнал ведутся с версии 5.3.3.'));
  const d=fold(root,'schedule',(r.enabled?'Ближайшее окно':'План на паузе')+' · '+coin(r.next.symbol)+' · '+time(r.next,true)+' UTC');
  d.append(el('p','Сегодня по UTC · интервал 2 часа. Время удержания указано до досрочного выхода.'));
  for(const s of r.schedule){
   const ob=r.observations.find(x=>x.id===s.id);
   const desc=ob?Object.values(ob.decisions).filter(x=>x==='open').length+' вход.':r.at>=s.at+60000?'Пропущено':s.control?'С контролем':'По сигналу';
   row(d,time(s.at,true)+' · '+coin(s.symbol)+' · '+holds[s.horizon],desc);
  }
  root.append(el('h3','Счета стратегий'));
  Object.keys(names).forEach((id,i)=>account(root,id,r.accounts[id],i));
  const journal=fold(root,'events','Журнал наблюдений · '+r.observations.length);
  if(!r.observations.length)journal.append(el('p','Записей пока нет. Пропущенные окна не заполняются задним числом.'));
  for(const o of r.observations.slice().reverse()){
   const detail=fold(journal,o.id,coin(o.symbol)+' · '+time(o.at)+' UTC · '+events[o.event]);
   row(detail,'Объём / среднее',money(o.volume));row(detail,'Дисбаланс',money(o.imbalance,3));row(detail,'Спред, б.п.',money(o.spread));
   for(const [sym,v] of Object.entries(o.corr))row(detail,'Корреляция с '+coin(sym),money(v,3));
   for(const [id,v] of Object.entries(o.decisions))row(detail,names[id][0],decisions[v]);
  }
  const audit=fold(root,'audit','Нагрузка и качество обучения');
  audit.append(el('p','Циклы обучения 4.x · '+(r.training?'включены':'пауза')+'. Время включает ожидание сети. Запросы истории учитываются только при наличии счётчика.'));
  for(const [i,name] of ['Исследования','Прогнозы'].entries()){
   const a=r.audit?.[i];audit.append(el('h4',name));
   if(!a?.calls){audit.append(el('p','Замеров пока нет.'));continue;}
   row(audit,'Вызовы',a.calls);row(audit,'Среднее / максимум',money(a.totalMs/a.calls,0)+' / '+a.maxMs+' мс');
   row(audit,'Запросы истории',a.requests+' за '+a.requestSamples+' выз.');
   row(audit,'Ожидание или кэш',['current','current_cached','waiting','unchanged','current_profile'].reduce((v,k)=>v+(a.statuses[k]||0),0));
   row(audit,'Ошибки или повторы',(a.statuses.error||0)+(a.statuses.retry||0));
  }
  audit.append(el('p','Сравнение моделей доступно во вкладке «Проверка».'));
  const rules=fold(root,'rules','Условия эксперимента');
  rules.append(el('p','Пять отдельных счетов по 1 000 USDT. Спот, только виртуальные покупки без плеча. До пяти позиций по 20 USDT на счёт. Комиссия 0,1% и проскальзывание 0,05% в каждую сторону поверх цен стакана.'),
   el('p','Стоп −2%, цель +4%. Выход по доступным ценам при очередной проверке. Между снимками цена может пересечь порог и вернуться. Просадка считается по доступным оценкам.'),
   el('p','Корреляция доходностей по 48 пятиминутным интервалам от 0,80 или неполные данные блокируют новый вход при открытой позиции на этом счёте.'),
   el('p','Пауза останавливает новые входы. Выходы продолжают проверяться. Обучение 4.x управляется отдельно. Хранятся до 20 последних закрытий на счёт и до 20 наблюдений, итоговые счётчики сохраняются.'));
  for(const x of root.querySelectorAll('details')){
   x.open=expanded.has(x.dataset.fold);
   if(x.dataset.fold===focused)x.querySelector('summary').focus({preventScroll:true});
  }
 }
 let state=null,busy=false;
 async function load(action='read'){
  if(busy)return;
  busy=true;$('alRefresh').disabled=$('alToggle').disabled=true;
  $('alStatus').textContent='Связь с сервером…';
  try{
   if(!tg?.initData||typeof tg.Serverless?.call!=='function')throw Error('Откройте приложение через Telegram.');
   const r=await new Promise((resolve,reject)=>{
    const timer=setTimeout(()=>reject(Error('Нет ответа. Обновите данные для проверки состояния.')),25000);
    tg.Serverless.call('cryptoLab',{action},(err,res)=>{clearTimeout(timer);err?reject(Error(err.message||'Нет доступа')):resolve(res);});
   });
   if(typeof r?.exists!=='boolean')throw Error('Данные лаборатории недоступны.');
   state=r;render(r);
  }catch(e){state=null;render(null);$('alStatus').textContent=e.message;}
  finally{busy=false;$('alRefresh').disabled=$('alToggle').disabled=false;}
 }
 $('alToggle').onclick=()=>{if(state?.exists)load(state.enabled?'pause':'start');};
 $('alRefresh').onclick=()=>load();
 $('alSetup').onclick=()=>$('cloudPanel').scrollIntoView({block:'start'});
 const refreshVisible=()=>{if(!$('lab').hidden&&!document.hidden)load();};
 new MutationObserver(refreshVisible).observe($('lab'),{attributes:true,attributeFilter:['hidden']});
 document.addEventListener('visibilitychange',refreshVisible);
 document.addEventListener('crypto-account-ready',refreshVisible);
 setInterval(refreshVisible,30000);
 refreshVisible();
})();
