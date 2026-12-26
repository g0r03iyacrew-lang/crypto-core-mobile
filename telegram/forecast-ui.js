'use strict';
(()=>{
 const $=id=>document.getElementById(id),tg=window.Telegram?.WebApp,fmt=v=>Number.isFinite(v)?v.toFixed(3):'—',pct=v=>Number.isFinite(v)?(v*100).toFixed(1)+'%':'—',date=t=>t?new Date(t).toLocaleString('ru-RU',{day:'numeric',month:'short',hour:'2-digit',minute:'2-digit'}):'—',price=v=>Number.isFinite(v)?v.toLocaleString('ru-RU',{maximumFractionDigits:8}):'—';
 const names=['Рост','Боковик','Снижение'],colors=['var(--teal)','var(--muted)','var(--red)'],venues={global:'Bybit Global',eu:'Bybit EU',binance:'Binance Spot'};
 const reason={history:'Исторический контроль не пройден',support:'Мало похожих наблюдений',separation:'Сценарии слишком близки',drift:'Точность на новых данных ухудшилась'};
 let state=null,busy=false,error='',chosen='m15';
 function el(tag,text='',cls=''){const e=document.createElement(tag);e.className=cls;e.textContent=text;return e;}
 function line(root,text,cls='hint'){root.append(el('p',text,cls));}
 function bars(root,p,label){
  line(root,label,'smalltitle');
  p.forEach((v,i)=>{const r=el('div','','sf-prob'),head=el('div','','flex between');head.append(el('span',names[i]),el('strong',pct(v)));const track=el('div','','sf-track'),fill=el('div');fill.style.width=(100*v)+'%';fill.style.background=colors[i];track.append(fill);r.append(head,track);root.append(r);});
 }
 function stats(root,h){
  const t=h.training,l=h.live;
  line(root,t?.hold?'Контроль: '+t.hold.n+' интервалов · Brier '+fmt(t.hold.brier)+' / база '+fmt(t.hold.base):t?.unavailable||'Историческая проверка ещё не завершена.');
  line(root,'Новые данные: '+l.n+' исследовательских прогнозов · '+l.admitted+' допущено · '+l.confirmedN+' подтверждено · '+l.missing+' пропущено · совпадение направления '+pct(l.accuracy));
  line(root,'Brier на новых данных: '+fmt(l.brier)+' / база '+fmt(l.base));
  if(l.variantN)line(root,'Текущий тип модели: '+l.variantN+' проверок · последние '+l.recentN+' · преимущество '+fmt(l.recentEdge));
  if(t?.reasons?.length)line(root,t.reasons.join(' · '));
 }
 function render(){
  const target=$('serverForecastResult'),audit=$('serverForecastAuditRows');target.replaceChildren();audit.replaceChildren();
  $('serverForecastMeta').textContent=busy?'Обновление…':state?.enabled?'Серверное обучение':state?.exists?'На паузе':'Не подключено';
  if(!state?.exists){$('serverForecastPair').textContent=error||'Ожидаем серверный счёт';line(target,error||'Серверный прогноз появится после запуска обучения в лаборатории.');line(audit,error||'Нет серверных результатов');return;}
  const market=state.market,symbol=market.symbol.replace(/USDT$/,'/USDT'),venue=venues[market.source]||market.source;
  $('serverForecastPair').textContent=symbol+' · '+venue;
  const profiles=state.profiles||[],select=$('serverForecastHorizon');
  if(select.options.length!==profiles.length){select.replaceChildren(...profiles.map(h=>{const o=el('option',h.name);o.value=h.id;return o;}));}
  if(!profiles.some(h=>h.id===chosen))chosen=profiles[0]?.id;
  select.value=chosen;const h=profiles.find(q=>q.id===chosen);
  const mismatch=$('source').value!==market.source||$('pair').value!==market.symbol;
  const stale=Date.now()-state.at>90000;
  if(error)line(target,'Сервер: '+error);
  if(mismatch)line(target,'Сервер обучается на '+symbol+' · '+venue+'. Для выбранной пары ниже доступен расчёт на устройстве.');
  else if(stale)line(target,'Снимок сервера устарел. Обновите данные.');
  else if(h){
   const f=h.forecast?.target>Date.now()?h.forecast:null,t=h.training;
   if(!f){
    target.append(el('div',h.awaitingSettlement?'Ожидается закрытие интервала':h.current?'Ожидается новый прогноз':'Подготовка модели','headline neutral'));
    if(!h.current&&h.progress?.ready!=null)line(target,h.progress.ready.toLocaleString('ru-RU')+' / '+h.count.toLocaleString('ru-RU')+' закрытых свечей');
    if(h.progress?.error)line(target,'Повторная загрузка рынка: '+h.progress.error);
    if(!state.enabled)line(target,'Обучение на паузе.');
   }else{
    const confirmed=!!(f.p&&f.confirmed&&state.enabled),candidate=!!f.p;
    const top=candidate?f.p.indexOf(Math.max(...f.p)):1;
    target.append(el('div',confirmed?names[top]+' — ведущий сценарий':candidate?'Исследовательская оценка':'Нет подтверждённого направления','headline '+(confirmed?(top===0?'up':top===2?'down':'neutral'):'neutral')));
    line(target,'От '+price(f.reference)+' USDT · свеча '+date(f.anchor)+' · прогноз до '+date(f.target));
    line(target,'Зафиксирован '+date(f.issuedAt)+' · движение более ±'+h.band.toLocaleString('ru-RU')+'%');
    if(candidate){bars(target,f.p,confirmed?'Оценка подтверждённой модели':'Экспериментальные вероятности');if(!confirmed)line(target,'Проверка на новых данных ещё не подтверждает модель.');}
    else{line(target,Object.entries(f.gates).filter(([,v])=>!v).map(([k])=>reason[k]).filter(Boolean).join(' · ')||'Прогноз больше не актуален.');bars(target,f.base,'Исторические частоты — не прогноз');}
   }
   stats(target,h);
  }
  for(const a of profiles){const box=el('details','','pf-card sf-audit'),t=a.training,l=a.live;box.append(el('summary',a.name+' · '+(a.current?t?.passed?'История пройдена':'Контроль не пройден':'Обучение')+' · '+l.n+' новых проверок'));
   stats(box,a);
   if(t?.candidates?.length){
    const comparison=el('details');comparison.append(el('summary','Сравнить 6 моделей'));
    line(comparison,'Настройка на двух периодах. Положительная разница Brier означает меньшую ошибку относительно базы. На контрольном периоде проверяется только выбранная модель.');
    for(const c of t.candidates)line(comparison,(c.id===t.which.id?'Выбрана · ':'')+c.id+' · Δ '+fmt(c.edge)+' · по периодам '+c.folds.map(f=>fmt(f.edge)+' ('+f.n+')').join(' / '));
    box.append(comparison);
   }
   if(t?.hold){line(box,'История: '+t.trainCount+' обуч. · '+t.tune.map(v=>v.n).join(' + ')+' настройка · '+t.hold.n+' контроль · обучение до '+date(t.trainLastLabel));line(box,'Преимущество по четырём контрольным периодам: '+t.blocks.map(fmt).join(' / '));}
   if(l.bins.length){line(box,'Калибровка: оценённая вероятность / фактическая частота','smalltitle');for(const b of l.bins)line(box,pct(b.expected)+' / '+pct(b.actual)+' · '+b.n+' наблюдений');}
   if(Object.keys(l.groups).length){line(box,'Контекст наблюдений','smalltitle');for(const [k,g] of Object.entries(l.groups))line(box,({'regime:up':'Растущий рынок','regime:down':'Падающий рынок','regime:range':'Боковой рынок','news:event':'Новости','news:quiet':'Без замеченных событий','news:unknown':'Новостной фон неизвестен'}[k]||k)+' · '+g.n+' · преимущество Brier '+fmt(g.edge));}
   audit.append(box);
  }
 }
 function rpc(){return new Promise((resolve,reject)=>{if(!tg?.initData||typeof tg.Serverless?.call!=='function'){reject(Error('Откройте через своего Telegram-бота'));return;}const timeout=setTimeout(()=>reject(Error('Сервер не ответил')),25000);try{tg.Serverless.call('cryptoForecast',{},(e,r)=>{clearTimeout(timeout);e?reject(Error(e.message||'Нет доступа')):resolve(r);});}catch(e){clearTimeout(timeout);reject(e);}});}
 async function refresh(){if(busy||document.hidden)return;busy=true;render();try{state=await rpc();error='';}catch(e){error=e.message;state=null;}finally{busy=false;render();}}
 $('serverForecastRead').onclick=refresh;$('serverForecastHorizon').onchange=e=>{chosen=e.target.value;render();};
 for(const id of ['source','pair'])$(id).addEventListener('change',()=>setTimeout(render,0));
 document.addEventListener('visibilitychange',()=>{if(!document.hidden)refresh();});
 refresh();setInterval(()=>{if(!document.hidden&&(!$('analysis').hidden||!$('validation').hidden))refresh();},30000);
})();
