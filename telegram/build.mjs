import {readFile,writeFile,mkdir,copyFile,rm,access,readdir} from 'node:fs/promises';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
const dir=path.dirname(fileURLToPath(import.meta.url)),root=path.resolve(dir,'..'),dist=path.join(dir,'dist');
await rm(dist,{recursive:true,force:true});await mkdir(dist,{recursive:true});
const base=await readFile(path.join(root,'index.html'),'utf8');
let html=base.replace('script-src \'self\';',"script-src 'self' https://telegram.org;").replace(/connect-src [^;]+;/,"connect-src 'self';").replace('CRYPTO CORE 4.1.1 · Live Learning Lab','CRYPTO CORE 5.3.3 · Telegram Cloud').replace('4.1.1</','5.3.3</').replace('LIVE LEARNING LAB','TELEGRAM CLOUD · PAPER');
html=html.replace('<script defer src="engine-v36.js"></script>','<script defer src="https://telegram.org/js/telegram-web-app.js"></script><script defer src="market-rpc.js"></script><script defer src="engine-v36.js"></script>');
html=html.replace('</head>','<script defer src="cloud-ui.js"></script><script defer src="news-ui.js"></script><script defer src="forecast-ui.js"></script><link rel="stylesheet" href="forecast-ui.css"><link rel="stylesheet" href="asymmetric-ui.css"><script defer src="asymmetric-ui.js"></script></head>');
const needle='<section id="lab" class="page" hidden>';
if(!html.includes(needle))throw Error('Lab section not found');
const controls=`<div class="panel" id="cloudPanel"><div class="section"><h2>Серверное обучение 4.x</h2><span class="meta" id="cloudState">Не подключено</span></div><p class="hint">Счета 4.x и лаборатория 5.3.3 управляются отдельно. Ускоренная загрузка истории в фоне, проверка всех горизонтов каждую минуту. Пропущенные рыночные снимки не восстанавливаются. Только Spot long, без реальных ордеров.</p><p id="cloudInfo" role="status" class="hint">Откройте через своего бота.</p><div id="cloudPairPanel" hidden class="pf-card"><h3>Привязка владельца</h3><p class="hint">Вставьте одноразовый код. Он не сохраняется в приложении. Выбранная пара используется для нового серверного PAPER-эксперимента.</p><label for="cloudPairCode" class="hint">Одноразовый код</label><input id="cloudPairCode" type="password" maxlength="32" autocomplete="off" autocapitalize="none" spellcheck="false" placeholder="32 символа" style="width:100%;margin:8px 0 12px"><div class="pf-buttons"><button id="cloudPairStart" class="primary">Привязать и запустить обучение</button><button id="cloudPairOnly">Только привязать для переноса</button></div><p class="hint">Новый счёт не удаляет локальные данные. Остановите локальный автопилот, чтобы не вести одинаковые эксперименты параллельно.</p></div><p id="cloudHealth" class="hint" role="status"></p><div id="cloudTrainingProgress" role="status"></div><div id="cloudEvidence"></div><div id="cloudStats"></div><div class="pf-buttons"><button id="cloudHealthButton">Проверить API сервера</button><button id="cloudRead">Обновить сервер</button><button id="cloudCreate" disabled>Создать серверный счёт</button><button id="cloudImport" disabled>Перенести портфель 4.x</button><button id="cloudStart" disabled>Запустить обучение</button><button id="cloudStrict" disabled>Запустить строгий</button><button id="cloudPause" disabled>Пауза счетов 4.x</button><button id="cloudExport" disabled>Экспорт сервера</button></div><p class="hint">Старые локальные счета ниже независимы. Не запускайте одновременно один и тот же эксперимент локально и в облаке.</p></div>`;
const labPanel=`<div class="panel" id="asymmetricLab">
 <div class="al-kicker">PAPER · 5.3.3 <span id="alState">Подключение</span></div>
 <h2>Asymmetric Lab</h2>
 <p class="hint" id="alStatus" role="status">Ожидаем серверный счёт</p>
 <div class="al-controls"><button id="alToggle" hidden>Запустить тест</button><button id="alSetup" hidden>К настройке</button><button id="alRefresh">Обновить</button></div>
 <div id="alReport"></div>
</div>`;
html=html.replace(needle,needle+labPanel+controls);
const forecastPanel=`<div class="panel forecast" id="serverForecast"><div class="section"><h2>Прогноз сервера</h2><span class="meta" id="serverForecastMeta">Подключение</span></div><p class="hint" id="serverForecastPair">—</p><label for="serverForecastHorizon" class="hint">Горизонт</label><select id="serverForecastHorizon"></select><div id="serverForecastResult" role="status"></div><div class="flex between wrap"><button id="serverForecastRead" class="primary">Обновить прогноз</button><button class="ghost" data-nav="validation">Проверка точности →</button></div></div>`;
const forecastAnchor='<div class="panel forecast"><div class="section"><h2>Прогноз движения</h2>';
if(!html.includes(forecastAnchor))throw Error('Forecast panel not found');
html=html.replace(forecastAnchor,forecastPanel+forecastAnchor.replace('Прогноз движения','Прогноз на устройстве'));
const validationAnchor='<section id="validation" class="page" hidden><div class="pagehead"><h2>Проверка прогнозов</h2></div>';
if(!html.includes(validationAnchor))throw Error('Validation panel not found');
html=html.replace(validationAnchor,validationAnchor+`<div class="panel" id="serverForecastAudit"><h2>Точность серверных прогнозов</h2><p class="hint">Brier: меньше — лучше. Сравнение с исторической частотой. Каждый прогноз фиксируется до закрытия интервала; пропущенные прогнозы не создаются задним числом.</p><div id="serverForecastAuditRows"></div></div>`);

// Keep historical manually annotated records accessible, but default to server-fed news.
const newsStart='<div class="panel"><div class="section"><h2>Новостные события</h2>';
const newsEnd='<div id="labEvents"></div></div>';
const start=html.indexOf(newsStart),end=html.indexOf(newsEnd,start);
if(start<0||end<0)throw Error('News panel not found');
const previous=html.slice(start,end+newsEnd.length)
 .replace('<div class="panel"><div class="section"><h2>Новостные события</h2><span class="meta">Ручная разметка</span></div>','<details class="panel"><summary>Архив ручной разметки</summary>')
 .replace('Автоматический индекс Трампа ещё не подключён.','Ручные оценки не используются серверной лентой.')
 .replace(/<\/div>$/,'</details>');
const news=`<div class="panel" id="serverNews"><div class="section"><h2>Новости рынка</h2><span class="meta" id="newsStatus">Ожидает подключения</span></div><p class="hint">Сервер опрашивает по два источника каждые 5 минут. Заголовки и ссылки — от издателей; классификация по темам — CRYPTO CORE.</p><div class="pf-card" style="margin-top:12px"><div class="section"><h3>Политика США / Трамп</h3><span class="meta">24 ч</span></div><p id="newsPolitics" style="font-size:1.55rem;font-weight:700">—</p><p class="hint">Новые релевантные публикации Белого дома и Federal Register, замеченные после первой загрузки. Это счётчик активности, не оценка роста или падения.</p><p id="newsMeasured" class="hint">Измеренные реакции BTC/USDT: —</p></div><div class="pf-buttons"><button id="newsRead">Обновить ленту</button></div><p class="hint" id="newsInfo" role="status">Данные появятся после серверного опроса.</p><details><summary id="newsSourceSummary">Состояние источников</summary><div id="newsSources"></div></details><div id="newsItems"></div><p class="hint">Реакция — изменение BTC/USDT Bybit Global по закрытым минутным свечам через 15 и 60 минут после первого наблюдения. Это не доказательство причинности и не прогноз. Старые новости не симулируются задним числом.</p></div>`;
html=html.slice(0,start)+news+previous+html.slice(end+newsEnd.length);

await writeFile(path.join(dist,'index.html'),html);
for(const src of [...base.matchAll(/(?:src|href)="([^"#]+\.(?:js|css|webmanifest|png))"/g)].map(m=>m[1])){if(src.includes('://'))continue;try{await copyFile(path.join(root,src),path.join(dist,src));}catch(e){if(src!=='icon.png')throw e;}}
for(const f of ['sw.js','worker-v37.js'])await copyFile(path.join(root,f),path.join(dist,f));
await copyFile(path.join(dir,'cloud-ui.js'),path.join(dist,'cloud-ui.js'));
await copyFile(path.join(dir,'market-rpc.js'),path.join(dist,'market-rpc.js'));
await copyFile(path.join(dir,'news-ui.js'),path.join(dist,'news-ui.js'));
for(const f of ['forecast-ui.js','forecast-ui.css','asymmetric-ui.js','asymmetric-ui.css'])await copyFile(path.join(dir,f),path.join(dist,f));
// Rewrite only the generated Telegram build; the GitHub Pages app is unchanged.
let transport=await readFile(path.join(root,'market-v411.js'),'utf8');
if(!transport.includes('fetcher=globalThis.fetch'))throw Error('Market transport signature changed');
transport=transport.replace('fetcher=globalThis.fetch','fetcher=globalThis.CryptoMarketRPC.fetch').replace("throw Error('Нет доступа к '+config.name+' (сеть, CORS или регион)')","throw Error(e?.message||('Telegram: нет данных '+config.name))");
await writeFile(path.join(dist,'market-v411.js'),transport);
let app=await readFile(path.join(root,'app-v411.js'),'utf8');app=app.replace("'Публичный рынок · '","'Telegram-сервер · '");await writeFile(path.join(dist,'app-v411.js'),app);

// Copy exact existing pure engines into the SDK module space, with lexical ESM imports.
const transforms=[['paper-v38.js','paper.js','Paper38',[]],['strategy-v411.js','strategy.js','Strategy40',[]],['portfolio-v40.js','portfolio.js','Portfolio40',[['Strategy40','strategy.js'],['Paper38','paper.js']]],['research-v411.js','research.js','Research41',[['Strategy40','strategy.js'],['Portfolio40','portfolio.js'],['Paper38','paper.js']]]];
for(const [src,dest,name,deps] of transforms){let code=await readFile(path.join(root,src),'utf8');const token='globalThis.'+name+'=';if(!code.includes(token))throw Error('Engine shape changed: '+src);if(name==='Portfolio40'){
 const from='function historyOK(h,p,clock,now){',len='h.rows.length===p.count';
 if(!code.includes(from)||!code.includes(len)||!code.includes('if(!historyOK(h,p,c.clock,now)||!currentReport'))throw Error('Live history adapter shape changed');
 code=code.replace(from,'function historyOK(h,p,clock,now,live=false){if(live&&h?.live===true){try{S.validate(h.rows,p,false);}catch{return false;}}').replace(len,'(h.rows.length===p.count||live&&h.live===true&&h.rows.length===Math.min(1500,p.count))').replace('if(!historyOK(h,p,c.clock,now)||!currentReport','if(!historyOK(h,p,c.clock,now,true)||!currentReport');
 }
 if(name==='Research41'){const from='if(!A.historyOK(h,p,c.clock,now)||!current(l,p,h)';if(!code.includes(from))throw Error('Research live history adapter shape changed');code=code.replace(from,'if(!A.historyOK(h,p,c.clock,now,true)||!current(l,p,h)');
 const chooseFrom='function choose(l,p,h){', sortFrom='b.score-a.score||a.id.localeCompare(b.id)', callFrom='const sig=choose(l,p,h);';
 if(!code.includes(chooseFrom)||!code.includes(sortFrom)||!code.includes(callFrom))throw Error('Research priority adapter shape changed');
 code=code.replace(chooseFrom,'function choose(l,p,h,preferred=null){').replace(sortFrom,'Number(b.id===preferred)-Number(a.id===preferred)||b.score-a.score||a.id.localeCompare(b.id)').replace(callFrom,"const priority=c.priority?.[p.id],sig=choose(l,p,h,priority?.period===S.period(p,h.anchor)?priority.rule:null);");}
 code=deps.map(([n,p])=>`import {${n}} from './${p}';`).join('\n')+'\n'+code.replace(token,'export const '+name+'=');await writeFile(path.join(dir,'tgcloud/lib',dest),code);}
await rm(path.join(dir,'tgcloud/lib/owner.generated.js'),{force:true});
const raw=process.env.CRYPTO_TG_OWNER_ID||'0';if(!/^\d{1,15}$/.test(raw)||!Number.isSafeInteger(Number(raw)))throw Error('Invalid owner ID');await writeFile(path.join(dir,'tgcloud/lib/owner_generated.js'),`export const OWNER_ID = ${Number(raw)};\n`);
// The cloud validates module path segments more strictly than Node's local resolver.
for(const entry of await readdir(path.join(dir,'tgcloud'),{recursive:true,withFileTypes:true})){
 if(!entry.isFile()||!entry.name.endsWith('.js'))continue;
 const moduleName=entry.name.slice(0,-3);if(!/^[A-Za-z0-9_-]+$/.test(moduleName))throw Error('Invalid cloud module filename: '+entry.name);
}
console.log('Cloud package built (owner access '+(Number(raw)>0?'configured':'locked')+').');
