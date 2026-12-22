import {readFile,writeFile,mkdir,copyFile,rm,access,readdir} from 'node:fs/promises';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
const dir=path.dirname(fileURLToPath(import.meta.url)),root=path.resolve(dir,'..'),dist=path.join(dir,'dist');
await rm(dist,{recursive:true,force:true});await mkdir(dist,{recursive:true});
const base=await readFile(path.join(root,'index.html'),'utf8');
let html=base.replace('script-src \'self\';',"script-src 'self' https://telegram.org;").replace('connect-src https:',"connect-src 'self' https:").replace('CRYPTO CORE 4.1.1 · Live Learning Lab','CRYPTO CORE 4.2 RC · Telegram Cloud').replace('4.1.1</','4.2 RC</').replace('LIVE LEARNING LAB','TELEGRAM CLOUD · PAPER');
html=html.replace('</head>','<script defer src="https://telegram.org/js/telegram-web-app.js"></script><script defer src="cloud-ui.js"></script></head>');
const needle='<section id="lab" class="page" hidden>';
if(!html.includes(needle))throw Error('Lab section not found');
const controls=`<div class="panel" id="cloudPanel"><div class="section"><h2>Серверное обучение</h2><span class="meta" id="cloudState">Не подключено</span></div><p class="hint">Отдельный PAPER-счёт на Telegram. Закрытое приложение не останавливает задачи сервера; пропущенные снимки не восстанавливаются. Только Spot long, без реальных ордеров.</p><p id="cloudInfo" role="status" class="hint">Откройте через своего бота.</p><p id="cloudHealth" class="hint" role="status"></p><div id="cloudStats"></div><div class="pf-buttons"><button id="cloudHealthButton">Проверить API сервера</button><button id="cloudRead">Обновить сервер</button><button id="cloudCreate" disabled>Создать серверный счёт</button><button id="cloudImport" disabled>Перенести портфель 4.x</button><button id="cloudStart" disabled>Запустить обучение</button><button id="cloudStrict" disabled>Запустить строгий</button><button id="cloudPause" disabled>Пауза обоих</button><button id="cloudExport" disabled>Экспорт сервера</button></div><p class="hint">Старые локальные счета ниже независимы. Не запускайте одновременно один и тот же эксперимент локально и в облаке.</p></div>`;
html=html.replace(needle,needle+controls);
await writeFile(path.join(dist,'index.html'),html);
for(const src of [...base.matchAll(/(?:src|href)="([^"#]+\.(?:js|css|webmanifest|png))"/g)].map(m=>m[1])){if(src.includes('://'))continue;try{await copyFile(path.join(root,src),path.join(dist,src));}catch(e){if(src!=='icon.png')throw e;}}
for(const f of ['sw.js','worker-v37.js'])await copyFile(path.join(root,f),path.join(dist,f));
await copyFile(path.join(dir,'cloud-ui.js'),path.join(dist,'cloud-ui.js'));
// Copy exact existing pure engines into the SDK module space, with lexical ESM imports.
const transforms=[['paper-v38.js','paper.js','Paper38',[]],['strategy-v411.js','strategy.js','Strategy40',[]],['portfolio-v40.js','portfolio.js','Portfolio40',[['Strategy40','strategy.js'],['Paper38','paper.js']]],['research-v411.js','research.js','Research41',[['Strategy40','strategy.js'],['Portfolio40','portfolio.js'],['Paper38','paper.js']]]];
for(const [src,dest,name,deps] of transforms){let code=await readFile(path.join(root,src),'utf8');const token='globalThis.'+name+'=';if(!code.includes(token))throw Error('Engine shape changed: '+src);code=deps.map(([n,p])=>`import {${n}} from './${p}';`).join('\n')+'\n'+code.replace(token,'export const '+name+'=');await writeFile(path.join(dir,'tgcloud/lib',dest),code);}
await rm(path.join(dir,'tgcloud/lib/owner.generated.js'),{force:true});
const raw=process.env.CRYPTO_TG_OWNER_ID||'0';if(!/^\d{1,15}$/.test(raw)||!Number.isSafeInteger(Number(raw)))throw Error('Invalid owner ID');await writeFile(path.join(dir,'tgcloud/lib/owner_generated.js'),`export const OWNER_ID = ${Number(raw)};\n`);
// The cloud validates module path segments more strictly than Node's local resolver.
for(const entry of await readdir(path.join(dir,'tgcloud'),{recursive:true,withFileTypes:true})){
 if(!entry.isFile()||!entry.name.endsWith('.js'))continue;
 const moduleName=entry.name.slice(0,-3);if(!/^[A-Za-z0-9_-]+$/.test(moduleName))throw Error('Invalid cloud module filename: '+entry.name);
}
console.log('Cloud package built (owner access '+(Number(raw)>0?'configured':'locked')+').');
