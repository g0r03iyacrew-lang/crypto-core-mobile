'use strict';
(()=>{
 const $=id=>document.getElementById(id),tg=window.Telegram?.WebApp;
 const strategies={
  random:['Контроль','Пять случайных окон из десяти без ценового сигнала.'],
  reversal:['Возврат в диапазон','Свеча закрывается в нижней пятой части диапазона.'],
  breakout:['Пробой вверх','Свеча закрывается выше максимума предыдущих 48 свечей.'],
  sweep:['Ложный пробой','Прокол нижней границы с закрытием внутри диапазона.'],
  hybrid:['Пробой с объёмом','Ложный пробой снизу с объёмом от 1,5 среднего.']
 };
 const ids=Object.keys(strategies);
 const types={freeze:'Пауза добавлений',resume:'Возобновление серии',entry:'Вход',exit:'Выход',skip:'Пропуск',start:'Запуск',pause:'Пауза входов',error:'Проблема с данными',recovery:'Котировки получены',missed:'Окно пропущено',gap:'Перерыв в наблюдении'};
 const events={sweep_lower:'Возврат снизу',sweep_upper:'Возврат сверху',sweep_both:'Обе границы',breakout_up:'Пробой вверх',breakout_down:'Пробой вниз',inside:'В диапазоне'};
 const reasons={manualEntry:'Вход по команде',marginHalf:'Убыток 50% маржи',seriesTarget:'Достигнута цель по марже',seriesClose:'Закрыто вручную',capacity:'Недостаточно средств или заявок',skip:'Нет сигнала',missing:'Не хватает данных',correlated:'Высокая корреляция',duplicate:'Пара уже открыта',limit:'Лимит позиций',stop:'Стоп',take:'Цель',time:'По времени',book:'Стакан недоступен',depth:'Недостаточно заявок',clock:'Время биржи недоступно',history:'История неполная',correlation:'Нет корреляции',window:'Окно истекло'};
 const holds={scalp:'30 мин',day:'4 ч',swing:'24 ч',position:'72 ч'};
 const exchanges={global:'Bybit Global',eu:'Bybit EU',binance:'Binance'};
 const fmt=(x,d=2)=>Number.isFinite(x)?x.toLocaleString('ru-RU',{minimumFractionDigits:d,maximumFractionDigits:d}):'—';
 const signed=x=>Number.isFinite(x)?(x>0?'+':'')+fmt(x):'—';
 const price=x=>Number.isFinite(x)?x.toLocaleString('ru-RU',{maximumSignificantDigits:9}):'—';
 const color=x=>x>0?'plus':x<0?'minus':'';
 const date=new Intl.DateTimeFormat('ru-RU',{timeZone:'Europe/Moscow',day:'2-digit',month:'2-digit',year:'2-digit',hour:'2-digit',minute:'2-digit'});
 const time=x=>x?date.format(x):'—';
 const coin=s=>s?.replace(/USDT$/,'')||'';
 const label=id=>id==='series'?'Переворот':strategies[id]?('ABCDE'[ids.indexOf(id)]+' · '+strategies[id][0]):'Система';
 const el=(tag,txt='',cls='')=>{const e=document.createElement(tag);e.className=cls;e.textContent=txt;return e;};
 function row(root,title,value,cls=''){
  const r=el('div','','line');r.append(el('span',title),el('b',value,cls));root.append(r);
 }
 function pair(main,sub,cls='grow',tint=''){
  const b=el('div','',cls);b.append(el('b',main,tint));if(sub)b.append(el('small',sub));return b;
 }
 function fold(parent,key,cls,...title){
  const d=el('details','',cls);d.dataset.fold=key;
  const summary=el('summary'),inside=el('div','','details');
  summary.append(...title);d.append(summary,inside);parent.append(d);return inside;
 }
 function account(root,id,r,i){
  const a=r.accounts[id],delta=a.equity==null?null:a.equity-r.rules.capital;
  const d=fold(root,id,'al-account',el('span','ABCDE'[i],'badge'),
   pair(strategies[id][0],'Открыто '+a.positions.length+' · Закрыто '+a.closed),
   pair(fmt(a.equity),signed(delta),'right',color(delta)));
  d.append(el('p',strategies[id][1]));
  for(const p of a.positions){
   const b=el('div','','position'),value=a.equity==null?null:p.mark-p.cost;
   row(b,coin(p.symbol)+' · открыта',signed(value),color(value));
   row(b,'Цена входа',price(p.entry));row(b,'Сумма',fmt(p.cost));
   b.append(el('small',time(p.opened)+' → '+time(p.expires)+' МСК'));d.append(b);
  }
  row(d,'Свободно',fmt(a.cash));row(d,'Закрытые сделки',signed(a.net),color(a.net));
  row(d,'Открытые позиции',signed(a.unrealized),color(a.unrealized));
  row(d,'Комиссии',fmt(a.fees,3));row(d,'Макс. просадка',fmt(a.dd,3)+'%');
  row(d,'Прибыльных',a.winRate==null?'—':fmt(a.winRate*100,1)+'%');
  row(d,'Среднее на сделку',signed(a.expectancy));row(d,'Пропуски по корреляции',a.corrBlocks);
  const control=r.accounts.random;
  if(i&&control.closed&&a.closed){
   const diff=a.expectancy-control.expectancy;
   row(d,'Разница с контролем на сделку',signed(diff),color(diff));
  }
  if(Object.keys(a.byHorizon).length){
   d.append(el('h3','Результат по сроку удержания'),el('small','Закрытия с версии 5.4.0'));
   for(const [k,name] of Object.entries(holds)){
    const h=a.byHorizon[k];if(h)row(d,name+' · прибыльных '+h.wins+' из '+h.n,signed(h.net),color(h.net));
   }
  }
  const link=el('button','История стратегии →','quiet');
  link.onclick=()=>{$('strategy').value=id;$('symbol').value='';$('kind').value='all';navigate('tradeHistory');};
  d.append(link);
 }
 const seriesSetup=()=>({symbol:$('seriesSymbol').value,side:$('seriesSide').value,leverage:Number($('seriesLeverage').value)});
 function previewSeries(){
  const {side,leverage}=seriesSetup(),long=side==='long';
  $('seriesOpen').disabled=busy;
  $('seriesOpen').textContent='Открыть '+side.toUpperCase()+' · маржа 20 USDT';
  $('seriesPreview').textContent=(long?'LONG 20 → SHORT 40 → LONG 60':'SHORT 20 → LONG 40 → SHORT 60')+
   ' USDT маржи. Объёмы при '+leverage+'× — '+[20,40,60].map(m=>m*leverage).join(' → ')+
   ' USDT. При входе по 100 второй порог '+(long?'≤ ':'≥ ')+price(100+(long?-50:50)/leverage)+'.';
 }
 function renderSeries(s){
  const wallet=$('seriesBalances'),positions=$('seriesPositions');
  wallet.replaceChildren();positions.replaceChildren();
  $('seriesSetup').hidden=s.active;$('seriesLive').hidden=!s.active;
  $('seriesStatus').textContent=s.active?coin(s.symbol)+'/USDT · '+s.legs.length+' из 3 · '+(s.paused?'Добавления на паузе':s.pnl==null?'Нет оценки':signed(s.pnl)+' USDT'):'Отдельный счёт · '+fmt(s.capital)+' USDT';
  row(wallet,'Стоимость счёта',fmt(s.equity)+' USDT');
  row(wallet,'Закрыто серий · '+s.closed,signed(s.net),color(s.net));
  if(!s.active){
   if(s.closed){
    row(wallet,'Последняя серия',signed(s.lastNet),color(s.lastNet));
    row(wallet,'Причина закрытия',s.lastWinner?'Цель достигнута · № '+s.lastWinner:'Вручную');
   }
   previewSeries();return;
  }
  row(wallet,'Серия № '+s.number+' · итог сейчас',signed(s.pnl),color(s.pnl));
  row(wallet,'Маржа · плечо '+s.leverage+'×',fmt(s.reserved)+' USDT');
  row(wallet,'Объём при входе',fmt(s.notional)+' USDT');
  row(wallet,'Середина стакана',price(s.mid));
  row(wallet,'Цель одной позиции','+'+fmt(s.target)+' USDT');
  positions.append(el('small','Когда одна позиция заработает '+s.target+' USDT после расходов, серия закроется целиком. Итог учитывает убытки остальных позиций.'));
  if(!s.fresh||s.issue)positions.append(el('p',s.issue==='capacity'?'Недостаточно доступных средств или объёма в стакане. Вход пропущен.':'Нет свежей оценки. Ждём новый стакан.','warning'));
  const last=s.legs.at(-1);
  if(last.trigger!=null)positions.append(el('p',(s.paused?'Добавления остановлены. ':'')+
   'Порог для входа № '+(last.index+1)+' · убыток '+(last.cost/2)+' USDT по позиции № '+last.index+'. Цена '+(last.side==='long'?'≤ ':'≥ ')+price(last.trigger)+'.'));
  else positions.append(el('p','Все три позиции открыты. Новых входов не будет.'));
  for(const leg of s.legs){
   const box=el('div','','position');
   row(box,leg.index+' · '+leg.side.toUpperCase()+' · маржа '+leg.cost,fmt(leg.notional)+' USDT');
   row(box,'Результат по цене',signed(leg.markPnl),color(leg.markPnl));
   row(box,'После расходов',signed(leg.pnl),color(leg.pnl));
   row(box,'Вход · '+time(leg.opened),price(leg.entry));
   row(box,'Выход сейчас',price(leg.exit));
   positions.append(box);
  }
  positions.append(el('small','Пауза добавлений сохраняет автовыход. Можно закрыть всю серию вручную.'));
  $('seriesPause').hidden=s.legs.length===3;
  $('seriesPause').textContent=s.paused?'Возобновить добавления':'Остановить добавления';
 }
 async function seriesCommand(action){
  if(busy||!state?.exists)return;
  const version=state.series.version;
  const input={action,version,...action==='seriesOpen'?seriesSetup():{}};
  const buttons=['seriesPause','seriesOpen','seriesClose','alRefresh','alToggle'];
  busy=true;buttons.forEach(id=>$(id).disabled=true);
  $('seriesMessage').textContent='Проверяем состояние…';
  try{
   const r=await rpc('cryptoLab',input);
   if(!r?.exists||!r.series)throw Error('Обновите данные лаборатории.');
   state=r;render(r);
   $('seriesMessage').textContent=action==='seriesClose'?'Серия закрыта. Результат записан в историю.':'Изменения записаны в историю.';
  }catch(e){
   $('seriesMessage').textContent=e.message+' Проверьте состояние перед повтором.';
   try{const r=await rpc('cryptoLab',{action:'read'});if(r?.exists){state=r;render(r);}}catch{}
  }finally{busy=false;buttons.forEach(id=>$(id).disabled=false);previewSeries();}
 }
 function render(r){
  const root=$('alReport');
  const expanded=new Set([...root.querySelectorAll('details[open]')].map(x=>x.dataset.fold));
  const focus=document.activeElement?.closest?.('details')?.dataset.fold;
  root.replaceChildren();
  $('setup').hidden=!!r.exists;$('cloudPairPanel').hidden=true;
  document.querySelector('nav').hidden=!r.exists;
  if(!r.exists){
   for(const e of document.querySelectorAll('main section'))e.hidden=true;
   $('alState').textContent='Настройка';$('alStatus').textContent='Серверный счёт ещё не создан';return;
  }
  $(section).hidden=false;renderSeries(r.series);$('legacy').hidden=!r.oldAccount;
  const ac=Object.values(r.accounts),sum=fn=>ac.reduce((v,a)=>v+fn(a),0),open=sum(a=>a.positions.length);
  const equity=ac.every(a=>a.equity!=null)?sum(a=>a.equity):null;
  const lag=r.enabled&&(!r.lastAttempt||r.at-r.lastAttempt>(open?180000:1050000));
  $('alToggle').textContent=r.enabled?'Пауза входов A–E':'Запустить A–E';
  $('alToggle').className=r.enabled?'':'primary';
  $('alState').textContent=r.enabled?(lag?'Ждём проверку':'В работе'):(open?'Только выходы':'Пауза');
  if(r.series.active&&!r.enabled)$('alState').textContent='Серия № '+r.series.number;
  $('alState').className=r.enabled||r.series.active?'running':'';
  $('alStatus').textContent=exchanges[r.source]+' · '+(r.lastAttempt?'Проверка '+time(r.lastAttempt)+' МСК':'До первой проверки');
  $('total').textContent=fmt(equity);
  const change=equity==null?null:equity-r.rules.capital*ac.length;
  $('change').textContent=change==null?'Ждём свежую оценку':signed(change)+' USDT с начала теста';
  $('change').className=color(change);
  $('summary').replaceChildren();
  for(const [title,value,cls] of [['Закрытый итог',signed(sum(a=>a.net)),color(sum(a=>a.net))],['Открыто',open],['Закрыто',sum(a=>a.closed)]]){
   const box=el('div');box.append(el('small',title),el('b',value,cls));$('summary').append(box);
  }
  $('pauseNote').textContent=!r.enabled&&open?'Позиции продолжают проверяться. Новых входов нет.':r.enabled?'Счета A–E · без плеча':'По 1 000 USDT на старте · только виртуальные сделки';
  $('notice').replaceChildren();
  if(equity==null)$('notice').append(el('p','Есть позиции без свежей цены. Общая оценка временно скрыта.','warning'));
  if(r.issues.length)$('notice').append(el('p',r.issues.map(x=>{const [key,s]=x.split(':');return reasons[key]+' · '+coin(s);}).join(' / '),'warning'));
  if(r.legacyOpen)$('notice').append(el('p','Под наблюдением до выхода осталось позиций 4.x — '+r.legacyOpen+'.','warning'));
  if(r.legacy)$('notice').append(el('p','Ранние сделки учтены в балансе. Просадка и комиссии ведутся с 5.3.3.'));
  const d=fold(root,'schedule','',pair((r.enabled?'Ближайшее окно':'План на паузе')+' · '+coin(r.next.symbol),time(r.next.at)+' МСК · '+holds[r.next.horizon]));
  d.append(el('p','Десять окон на сутки по UTC. Здесь время указано по Москве.'));
  for(const s of r.schedule){
   const ob=r.observations.find(x=>x.id===s.id);
   const desc=ob?'Входов '+ob.opens:r.at>=s.at+60000?'Пропущено':s.control?'С контролем':'По сигналу';
   row(d,time(s.at).slice(-5)+' · '+coin(s.symbol)+' · '+holds[s.horizon],desc);
  }
  root.append(el('h2','Счета стратегий'));
  ids.forEach((id,i)=>account(root,id,r,i));
  for(const x of root.querySelectorAll('details')){
   x.open=expanded.has(x.dataset.fold);
   if(x.dataset.fold===focus)x.querySelector('summary').focus({preventScroll:true});
  }
 }
 function eventCard(e){
  const title=types[e.kind]+(e.symbol?' · '+coin(e.symbol)+'/USDT':'');
  const desc=e.series?'Серия № '+e.series+(e.leg?' · '+e.leg+' · '+e.side.toUpperCase():''):e.strategy?label(e.strategy):'Система';
  const right=e.kind==='exit'?signed(e.pnl):e.kind==='entry'?fmt(e.cost):e.kind==='skip'&&e.strategy==='random'&&e.reason==='skip'?'Вне контроля':reasons[e.reason]||'';
  const d=fold($('events'),'row-'+e.seq,e.kind+(e.pnl<0?' loss':''),pair(title,desc),pair(right,time(e.at),'right',e.kind==='entry'?'blue':color(e.pnl)));
  row(d,'Запись № '+e.seq,types[e.kind]);
  if(e.imported)d.append(el('p','Перенесено из сохранённой истории 5.3.3.'));
  if(e.reason)row(d,'Причина',e.strategy==='random'&&e.reason==='skip'?'Вне контрольной выборки':reasons[e.reason]||e.reason);
  if(e.event)row(d,'Свеча',events[e.event]);
  if(e.series){
   if(e.leverage)row(d,'Плечо',e.leverage+'×');
   if(e.notional)row(d,'Объём при входе',fmt(e.notional));
   if(e.trigger!=null)row(d,'Порог входа',price(e.trigger));
   if(e.triggerPnl!=null)row(d,'Результат предыдущей по цене',signed(e.triggerPnl));
   if(e.mid!=null)row(d,'Середина стакана',price(e.mid));
   if(e.target!=null)row(d,'Цель одной позиции','+'+fmt(e.target)+' USDT');
   if(e.winner)row(d,'Достигла цели','Позиция № '+e.winner);
   if(e.seriesNet!=null)row(d,'Вся серия',signed(e.seriesNet),color(e.seriesNet));
  }
  if(strategies[e.strategy]&&e.kind==='entry')d.append(el('p',strategies[e.strategy][1]));
  if(e.horizon)row(d,'План удержания',holds[e.horizon]);
  if(e.from)row(d,'Нет наблюдений с',time(e.from));
  if(e.kind==='start')d.append(el('p','Разрешены новые виртуальные входы по расписанию.'));
  if(e.kind==='pause')d.append(el('p','Входы остановлены. Контроль выходов остаётся включён.'));
  if(e.opened)row(d,'Время входа',time(e.opened));
  if(e.expires)row(d,'Срок выхода',time(e.expires));
  if(e.kind==='exit')row(d,'Время выхода',time(e.at));
  for(const [k,name] of [['entry','Цена входа'],['exit','Цена выхода'],['qty','Количество']])if(e[k]!=null)row(d,name,price(e[k]));
  for(const [k,name] of [['cost',e.series?'Маржа':'Сумма входа'],['fees','Комиссии'],['cash','Свободно после'],['volume','Объём / среднее'],['spread','Спред, б.п.'],['imbalance','Дисбаланс'],['corr','Макс. корреляция']])if(e[k]!=null)row(d,name,fmt(e[k],3));
  if(e.pnl!=null)row(d,'Итог сделки',signed(e.pnl),color(e.pnl));
 }
 function rpc(name,input={}){
  return new Promise((resolve,reject)=>{
   if(!tg?.initData||typeof tg.Serverless?.call!=='function')return reject(Error('Откройте приложение через Telegram.'));
   const timer=setTimeout(()=>reject(Error('Нет ответа сервера. Обновите данные.')),25000);
   try{tg.Serverless.call(name,input,(err,res)=>{clearTimeout(timer);err?reject(Error(err.message||'Нет доступа')):resolve(res);});}
   catch(e){clearTimeout(timer);reject(e);}
  });
 }
 let section='asymmetricLab',state=null,busy=false,next=null,epoch=0,browsing=false;
 const filters=()=>({kind:$('kind').value,strategy:$('strategy').value,symbol:$('symbol').value});
 async function showHistory(reset=true){
  if(!state?.exists)return;
  const id=++epoch;browsing=!reset;
  if(reset){$('events').replaceChildren();next=null;}
  $('more').hidden=true;$('historyStatus').textContent='Загружаем историю…';$('csvStatus').textContent='';
  try{
   const r=await rpc('cryptoHistory',{...filters(),...next?{before:next}:{}});
   if(id!==epoch)return;
   for(const item of r.rows)eventCard(item);
   next=r.next;$('more').hidden=!next;
   const count=$('events').childElementCount;
   $('historyStatus').textContent=count?'Показано '+count+(next?' · доступны более ранние записи':''):next?'В этой части журнала совпадений нет. Проверьте предыдущие записи.':r.total?'По выбранным фильтрам записей нет.':'Журнал пока пуст. Здесь появятся входы, выходы и причины пропусков.';
  }catch(e){if(id===epoch){$('historyStatus').textContent=e.message;$('more').hidden=!next;}}
 }
 function navigate(id){
  section=id;epoch++;
  for(const e of document.querySelectorAll('main section'))e.hidden=e.id!==id;
  for(const b of document.querySelectorAll('nav button'))if(b.dataset.nav===id)b.setAttribute('aria-current','page');else b.removeAttribute('aria-current');
  if(id==='tradeHistory')showHistory();
  if(id==='asymmetricLab')load();
  window.scrollTo(0,0);
 }
 async function load(action='read'){
  if(busy)return;busy=true;
  const buttons=['alToggle','alRefresh','create','pair'];buttons.forEach(id=>$(id).disabled=true);
  try{
   if(action==='pair'){await rpc('cryptoPair',{code:$('cloudPairCode').value.trim(),start:false});$('cloudPairCode').value='';}
   if(action==='create')await rpc('cryptoControl',{action:'create',source:$('source').value});
   const r=await rpc('cryptoLab',{action:['start','pause'].includes(action)?action:'read'});
   if(typeof r?.exists!=='boolean')throw Error('Данные лаборатории недоступны.');
   state=r;render(r);if(section==='tradeHistory'&&r.exists)showHistory();
  }catch(e){
   state=null;$('alState').textContent='Нет связи';$('alState').className='';
   $('alStatus').textContent=e.message;$('alToggle').hidden=true;
   if(/привязан|одноразовый код/.test(e.message))$('cloudPairPanel').hidden=false;
   for(const elm of document.querySelectorAll('main section,nav'))elm.hidden=true;
   $('events').replaceChildren();epoch++;
  }finally{busy=false;buttons.forEach(id=>$(id).disabled=false);$('alToggle').hidden=!state?.exists;if(state?.exists)previewSeries();}
 }
 async function saveFile(data,name,type){
  const file=new File([data],name,{type});
  if(navigator.canShare?.({files:[file]})&&navigator.userActivation?.isActive){
   try{return await navigator.share({files:[file]});}catch(e){if(e.name==='AbortError')return;}
  }
  const a=el('a');a.href=URL.createObjectURL(file);a.download=name;document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(a.href),30000);
 }
 function csv(rows,source){
  const headers=['№','Биржа','Время UTC','Действие','Стратегия','Пара','Причина','Время входа UTC','Срок','Вход','Выход','Количество','Сумма или маржа','Комиссии','Результат','Свободно','Свеча','Объём / среднее','Спред (б.п.)','Дисбаланс','Корреляция','Серия','Позиция','Сторона','Плечо','Номинал','Порог входа','Результат предыдущей по цене','Середина стакана','Итог серии (последняя запись)','Цель одной позиции','Номер позиции, достигшей цели'];
  const quote=x=>'"'+String(x??'').replaceAll('"','""')+'"';
  const utc=x=>x?new Date(x).toISOString():'';
  const values=rows.map(e=>[e.seq,exchanges[source],utc(e.at),types[e.kind],label(e.strategy),e.symbol,reasons[e.reason],utc(e.opened),holds[e.horizon],e.entry,e.exit,e.qty,e.cost,e.fees,e.pnl,e.cash,events[e.event],e.volume,e.spread,e.imbalance,e.corr,e.series,e.leg,e.side,e.leverage,e.notional,e.trigger,e.triggerPnl,e.mid,e.lastLeg?e.seriesNet:'',e.target,e.winner]);
  return '\uFEFF'+[headers,...values].map(line=>line.map(quote).join(';')).join('\r\n');
 }
 $('export').onclick=async()=>{
  const selected=filters(),rows=[];let before=null;
  $('export').disabled=true;
  try{
   do{
    const r=await rpc('cryptoHistory',{...selected,...before?{before}:{}});
    if(r.next&&before&&r.next>=before)throw Error('Прервана выгрузка. Обновите журнал.');
    rows.push(...r.rows);before=r.next;$('csvStatus').textContent='Загружено записей · '+rows.length;
   }while(before);
   if(!rows.length){$('csvStatus').textContent='Нет записей для выгрузки.';return;}
   await saveFile(csv(rows,state.source),'CRYPTO-CORE-'+new Date().toISOString().slice(0,10)+'.csv','text/csv;charset=utf-8');
  }catch(e){$('csvStatus').textContent=e.message;}finally{$('export').disabled=false;}
 };
 $('health').onclick=async()=>{
  $('health').disabled=true;
  try{
   const r=await rpc('cryptoHealth',{market:{source:state.source,symbol:'BTCUSDT'}});
   $('quote').textContent=r.ok?exchanges[state.source]+' · '+time(r.bookAt)+' МСК · спрос '+price(r.bid)+' · предложение '+price(r.ask):'Нет свежего стакана';
  }catch(e){$('quote').textContent=e.message;}finally{$('health').disabled=false;}
 };
 $('legacy').onclick=async()=>{
  try{const r=await rpc('cryptoExport');await saveFile(JSON.stringify(r),'CRYPTO-CORE-4x.json','application/json');}
  catch(e){$('legacyStatus').textContent=e.message;}
 };
 for(const id of ids){
  $('strategy').add(new Option(label(id),id));
  $('strategies').append(el('h3',label(id)),el('p',strategies[id][1]));
 }
 for(const s of 'ADA AVAX BNB BTC DOGE ETH LINK LTC SOL XRP'.split(' '))$('symbol').add(new Option(s+'/USDT',s+'USDT'));
 $('strategy').add(new Option('Переворот','series'));
 for(const opt of Array.from($('symbol').options).slice(1))$('seriesSymbol').add(new Option(opt.text,opt.value));
 $('seriesSymbol').value='BTCUSDT';
 for(const id of ['seriesSide','seriesLeverage'])$(id).oninput=previewSeries;
 $('seriesOpen').onclick=()=>seriesCommand('seriesOpen');
 $('seriesClose').onclick=()=>seriesCommand('seriesClose');
 $('seriesPause').onclick=()=>seriesCommand(state.series.paused?'seriesResume':'seriesPause');
 $('seriesHistory').onclick=()=>{$('strategy').value='series';$('kind').value='all';$('symbol').value='';navigate('tradeHistory');};
 for(const id of ['strategy','symbol','kind'])$(id).onchange=()=>showHistory();
 for(const b of document.querySelectorAll('nav button'))b.onclick=()=>navigate(b.dataset.nav);
 $('more').onclick=()=>showHistory(false);
 $('alToggle').onclick=()=>{if(state?.exists)load(state.enabled?'pause':'start');};
 $('pair').onclick=()=>load('pair');$('create').onclick=()=>load('create');
 $('alRefresh').onclick=()=>section==='tradeHistory'&&state?.exists?showHistory():load();
 const refresh=()=>{
  if(document.hidden||!state?.exists||!(state.enabled||state.series.active||Object.values(state.accounts).some(a=>a.positions.length)))return;
  if(section==='asymmetricLab')load();
  else if(section==='tradeHistory'&&!browsing&&!$('events').querySelector('details[open]')&&$('events').childElementCount<=24&&!$('export').disabled&&window.scrollY<50)showHistory();
 };
 document.addEventListener('visibilitychange',()=>{if(!document.hidden&&section==='asymmetricLab')load();});
 setInterval(refresh,60000);
 tg?.ready?.();load();
})();
