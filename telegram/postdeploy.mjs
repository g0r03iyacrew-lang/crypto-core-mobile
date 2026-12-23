// Post-publication smoke tests and owner-authorized bot menu/profile setup.
// This script never logs raw server responses, owner IDs, credentials or account data.
import {getFiles,getTasks,getWebhook,runFunction} from './node_modules/@tgcloud/cli/src/api/endpoints.js';
import {readTasksSummary} from './node_modules/@tgcloud/cli/src/core/tasks.js';
const app='app8681209681',bot='AIStudentAliceBot',url=`https://${app}.tgcloud.ai/`;
const token=process.env.TGCLOUD_TOKEN||'',secretOwner=process.env.CRYPTO_TG_OWNER_ID||'';
const assert=(ok,n)=>{if(!ok)throw new Error(n);};
if(!/^app8681209681:[A-Za-z0-9_-]+$/.test(token)){console.error('Expected target token is missing or invalid.');process.exit(1);}
const safeStatus=e=>Number.isInteger(e?.status)&&e.status>=100&&e.status<=599?` HTTP ${e.status}`:'';
const check=async(label,fn)=>{try {const result=await fn();console.log(`${label}: ${result}`);return result;}catch(e){console.log(`${label}: FAILED${safeStatus(e)}`);return 'FAILED';}};
const run=async(source,extra={},args={})=>{const name='tasks/cryptoSmoke';const x=await runFunction(token,name,{...extra,[name]:source},args,{});return x?.result;};
let modules;
try {
 const s=await getFiles(token);const m=s?.canonical_modules;
 assert(m&&typeof m==='object'&&!Array.isArray(m),'modules');
 modules=Object.fromEntries(Object.entries(m).map(([k,v])=>[k.replace(/\.js$/,''),v]));
 assert(['handlers/message','schema','tasks/paperTick','endpoints/cryptoHealth','lib/owner_generated','lib/public-market','lib/paper'].every(k=>typeof modules[k]==='string'),'required modules');
 console.log('Published cloud modules: VERIFIED ('+Object.keys(modules).length+').');
 assert(s.static&&typeof s.static==='object','static');
 assert(s.schedules?.['crypto-paper-minute']?.task==='paperTick'&&s.schedules?.['crypto-paper-minute']?.cron==='* * * * *','schedule');
 console.log('Static bundle and minute schedule: VERIFIED.');
 const owner=modules['lib/owner_generated'].match(/OWNER_ID\s*=\s*(\d+)/)?.[1];
 assert(owner!==undefined,'owner flag');
 console.log('Deployed owner access: '+(Number(owner)>0?'CONFIGURED':'LOCKED')+'.');
 console.log('Owner secret exists: '+(secretOwner?'YES':'NO')+'.');
 if(secretOwner)console.log('Owner secret matches deployed owner: '+(owner===secretOwner?'YES':'NO')+'.');
 const identity=await run(`import {api} from 'sdk'; export default async function(input){const me=await api.getMe();return {ok:me?.username?.toLowerCase()===input.username.toLowerCase()};}`,{}, {username:bot});
 assert(identity?.ok===true,'identity');
 console.log('Bot identity: VERIFIED.');
 const web=await fetch(url,{signal:AbortSignal.timeout(20000),redirect:'error'});assert(web.ok&&(await web.text()).includes('id="cloudPanel"'),'hosted HTML');
 console.log('Hosted CRYPTO CORE HTML: VERIFIED.');
} catch(e){console.error('Publication/identity verification failed'+safeStatus(e)+'. No bot settings changed.');process.exit(1);}
await check('Webhook',async()=>{const r=await getWebhook(token);return r?.in_sync===true?'IN_SYNC':r?.in_sync===false?'OUT_OF_SYNC':'UNCONFIRMED';});
await check('Background schedule',async()=>{const t=readTasksSummary(await getTasks(token));const s=t.schedules?.find(v=>v.name==='crypto-paper-minute');return s&&s.enabled&&!s.paused&&t.inSync===true?'ENABLED_IN_SYNC':s&&s.enabled?'ENABLED_SYNC_UNCONFIRMED':'NOT_VERIFIED';});
await check('Database read',async()=>{const r=await run(`import {db} from 'sdk';import {portfolios} from '../schema.js'; export default async function(){await db.select({revision:portfolios.revision}).from(portfolios).limit(1).all();return {ok:true};}`,{schema:modules.schema});return r?.ok===true?'VERIFIED':'NOT_VERIFIED';});
for(const src of ['global','eu','binance']) await check('Market API '+src,async()=>{
 const r=await run(`import {fetch} from 'sdk';import {market} from '../lib/public-market.js';import {Paper38} from '../lib/paper.js';export default async function(input){try{const m={source:input.source,symbol:'BTCUSDT'},a=market(m,fetch);await a.time();const b=await a.depth();return {ok:Paper38.fresh(b,m.source,m.symbol,Date.now())};}catch(e){return {ok:false};}}`,{'lib/public-market':modules['lib/public-market'],'lib/paper':modules['lib/paper']},{source:src});return r?.ok===true?'FRESH_PUBLIC_DATA':'UNAVAILABLE_OR_STALE';});
// Only the authorized, verified bot is repurposed; no broadcasts or real trades.
const brand=await check('Bot profile',async()=>{const r=await run(`import {api} from 'sdk';export default async function(){const me=await api.getMe();if(me?.username?.toLowerCase()!=='aistudentalicebot')throw Error('wrong bot');await api.setMyName({name:'CRYPTO CORE'});await api.setMyName({name:'CRYPTO CORE',language_code:'ru'});await api.setMyDescription({description:'CRYPTO CORE — анализ публичного рынка криптовалют, прогнозы и лаборатория PAPER. Реальных ордеров нет; торговые решения принимаются вручную.'});await api.setMyShortDescription({short_description:'Рынок, прогнозы и PAPER-лаборатория. Ручная торговля; без автоматических реальных ордеров.'});const name=await api.getMyName();return {ok:name?.name==='CRYPTO CORE'};}`);return r?.ok===true?'VERIFIED':'NOT_VERIFIED';});
const menu=await check('Mini App menu',async()=>{const r=await run(`import {api} from 'sdk';export default async function(input){const me=await api.getMe();if(me?.username?.toLowerCase()!=='aistudentalicebot')throw Error('wrong bot');await api.setChatMenuButton({menu_button:{type:'web_app',text:'CRYPTO CORE',web_app:{url:input.url}}});await api.setMyCommands({commands:[{command:'start',description:'Открыть CRYPTO CORE'},{command:'id',description:'Мой Telegram ID для доступа'}]});const button=await api.getChatMenuButton();return {ok:button?.type==='web_app'&&button?.web_app?.url===input.url};}`,{}, {url});return r?.ok===true?'VERIFIED':'NOT_VERIFIED';});
if(brand!=='VERIFIED'||menu!=='VERIFIED')process.exitCode=1;
