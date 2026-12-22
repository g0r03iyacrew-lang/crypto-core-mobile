// Read-only management API preflight. Use the same API client as pinned CLI 0.3.0.
// Never log the token, arbitrary server messages, source files, or actual user data.
import {getFiles, runFunction} from './node_modules/@tgcloud/cli/src/api/endpoints.js';
const {EXPECTED_APP: app, EXPECTED_BOT: bot, TGCLOUD_TOKEN: token}=process.env;
const fail=(s)=>{console.error(s);process.exit(1);};
if (!/^app\d+$/.test(app||'') || !/^[A-Za-z0-9_]{5,32}$/.test(bot||'')) fail('Configured public target invalid.');
if (!token || !/^app\d+:[A-Za-z0-9_-]+$/.test(token) || !token.startsWith(app+':')) fail('CLI token format or app ID invalid. Paste the complete CLI token without spaces.');
function failure(stage,e){
  const status=Number.isInteger(e?.status)&&e.status>=100&&e.status<=599?e.status:null;
  const msg=String(e?.message||'');
  const category=status===401||status===403?'access rejected':status===404?'app or endpoint not found':status===429?'rate limit':status&&status>=500?'server error':/fetch failed|network|ENOTFOUND|ECONN/i.test(msg)?'network unavailable':/invalid response|not JSON/i.test(msg)?'unexpected API response':'API/runtime error';
  fail(`${stage}: ${category}${status?' (HTTP '+status+')':''}.`);
}
let state;
try {state=await getFiles(token);} catch(e){failure('Management API read',e);}
const isObject=x=>x!==null&&typeof x==='object'&&!Array.isArray(x);
const shape=x=>x===null?'null':Array.isArray(x)?`array(${x.length})`:isObject(x)?`object(${Object.keys(x).length})`:typeof x;
const fields=['revision','canonical_modules','modules','files','static','schedules','app_id','appId','bot','environment','ok','result','data','project','deploy','manifest','canonicalModules','code','source','version','status','success'];
const knownFields=x=>isObject(x)?fields.filter(k=>Object.hasOwn(x,k)).map(k=>`${k}:${shape(x[k])}`).join(', '):'';
console.log(`Management API authorized for ${app}; response ${shape(state)}; recognized fields [${knownFields(state)}].`);
for (const k of ['result','data','project','deploy']) if(isObject(state?.[k])) console.log(`Nested ${k}: [${knownFields(state[k])}].`);
const name='tasks/verifyCryptoBot';
const source=`import {api} from 'sdk';
export default async function(input){
  const me=await api.getMe();
  const verified=typeof me?.username==='string' && me.username.toLowerCase()===input.username.toLowerCase();
  console.log(verified?'CRYPTO_BOT_IDENTITY_VERIFIED':'CRYPTO_BOT_IDENTITY_MISMATCH');
  return {verified};
}`;
let execution;
try { execution=await runFunction(token,name,{[name]:source},{username:bot},{}); } catch(e){failure('Read-only bot identity execution',e);}
const logs=Array.isArray(execution?.log)?execution.log:[];
const has=(marker)=>logs.some(x=>x?.m===marker||x?.M===marker);
if(execution?.result?.verified===false||has('CRYPTO_BOT_IDENTITY_MISMATCH'))fail('Bot username does not match the confirmed target.');
if(execution?.result?.verified!==true&&!has('CRYPTO_BOT_IDENTITY_VERIFIED'))fail(`Bot identity response inconclusive; result ${shape(execution)}; result field ${shape(execution?.result)}; log count ${logs.length}. Deployment blocked.`);
console.log(`Bot identity verified: @${bot} (${app}).`);

const raw=state?.canonical_modules;
// Telegram serializes an empty module map as [] on a fresh app.
const modules=isObject(raw)?raw:Array.isArray(raw)&&raw.length===0?{}:null;
if(!modules)fail('Management API returned an unexpected snapshot format; no replacement performed.');
if(Object.values(modules).some(value=>typeof value!=='string'))fail('Snapshot contains modules without source; stop before replacement.');
console.log(`Remote module count: ${Object.keys(modules).length}.`);
const fresh=Number.isSafeInteger(state.revision)&&Object.keys(modules).length===0&&state.static===null&&isObject(state.schedules)&&Object.keys(state.schedules).length===0;
console.log(`Fresh unpublished app: ${fresh?'yes':'no'}.`);
if(process.env.MODE==='first-deploy'&&!fresh)fail('First deployment refused: remote code, static site, or schedules already exist, or snapshot is incomplete.');
