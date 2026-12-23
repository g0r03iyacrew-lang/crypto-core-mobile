'use strict';
(()=>{
 const $=id=>document.getElementById(id),tg=window.Telegram?.WebApp;
 let busy=false,last=null;
 const el=(tag,txt,cls='')=>{const e=document.createElement(tag);e.className=cls;e.textContent=txt;return e;};
 const d=t=>t?new Date(t).toLocaleString('ru-RU'):'—';
 const pct=x=>typeof x==='number'?(x>0?'+':'')+x.toLocaleString('ru-RU',{maximumFractionDigits:3})+'%':x===null?'нет данных':'ожидается';
 const request=()=>new Promise((resolve,reject)=>{
  if(!tg?.initData||typeof tg.Serverless?.call!=='function'){reject(Error('Откройте приложение через Telegram'));return;}
  const timer=setTimeout(()=>reject(Error('Сервер не ответил')),25000);
  try{tg.Serverless.call('cryptoNews',{},(err,res)=>{clearTimeout(timer);err?reject(Error(err.message||'Ошибка Telegram')):resolve(res);});}catch(e){clearTimeout(timer);reject(e);}
 });
 function render(x){
  if(!Array.isArray(x?.sources)||!Array.isArray(x?.events))throw Error('Некорректный ответ новостного сервера');
  const ok=x.sources.filter(s=>s.available).length,politics=x.sources.filter(s=>['whitehouse','register'].includes(s.id)&&s.available).length;
  $('newsStatus').textContent=ok?ok+' из '+x.sources.length+' доступны':'Нет свежих источников';
  $('newsStatus').style.color=ok?'var(--green,#50dfc4)':'#ffce78';
  $('newsPolitics').textContent=politics?String(x.politicsObserved)+' событий':'Нет подтверждённой ленты';
  $('newsMeasured').textContent='Реакции +60 мин: '+x.measured+' измерено';
  $('newsInfo').textContent='Данные сервера · '+d(x.at)+(politics===1?' · политика: одна лента из двух доступна':'');
  $('newsSourceSummary').textContent='Источники · '+ok+'/'+x.sources.length+' доступны';
  $('newsSources').replaceChildren(...x.sources.map(s=>{const b=el('div','','lab-log-item');b.append(el('b',s.name),el('p',(s.available?'Доступен':'Нет свежего подтверждения')+' · '+d(s.lastSuccess)+' · '+s.count+' записей','hint'));if(s.error)b.append(el('p',s.error,'hint'));return b;}));
  $('newsItems').replaceChildren(...(x.events.length?x.events.map(n=>{
   const box=el('div','','pf-card'),heading=el('h3',n.title),source=x.sources.find(s=>s.id===n.source)?.name||n.source;
   const meta=el('p',source+' · '+n.topic,'hint'),time=el('p','Опубликовано: '+(n.publishedAt?d(n.publishedAt):n.publishedDate+' (без времени)')+' · получено '+d(n.seenAt),'hint');
   box.append(meta,heading,time);
   if(n.track){box.append(el('p','BTC/USDT · 15 мин: '+pct(n.reaction?.m15)+' · 60 мин: '+pct(n.reaction?.m60),'hint'));}
   else if(n.baseline)box.append(el('p','Первоначальная загрузка · вне теста реакции','hint'));
   try{const u=new URL(n.url);if(u.protocol==='https:'&&!u.username&&!u.password){const a=el('a','Читать источник ↗');a.href=u.href;a.target='_blank';a.rel='noopener noreferrer';box.append(a);}}catch{}
   return box;
  }):[el('p',ok?'Свежих событий нет':'Сервер ещё собирает новости.','hint')]));
 }
 async function refresh(){if(busy)return;busy=true;$('newsRead').disabled=true;try{last=await request();render(last);}catch(e){$('newsStatus').textContent='Не обновлено';$('newsInfo').textContent=e.message+(last?' · показана последняя полученная лента':'');}finally{busy=false;$('newsRead').disabled=false;}}
 $('newsRead').onclick=refresh;
 if(tg?.initData){refresh();setInterval(()=>{if(!document.hidden&&!$('lab').hidden)refresh();},60000);document.addEventListener('visibilitychange',()=>{if(!document.hidden)refresh();});}
})();
