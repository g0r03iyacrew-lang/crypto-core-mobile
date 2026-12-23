// Fixed public publishers; untrusted titles are plain text, never executable markup.
// No API credentials, fabricated headlines, sentiment predictions or order access.
export const FEEDS=Object.freeze({
 fed:{name:'ФРС США',url:'https://www.federalreserve.gov/feeds/press_all.xml',hosts:['www.federalreserve.gov','federalreserve.gov'],kind:'rss'},
 sec:{name:'SEC',url:'https://www.sec.gov/rss/news/press.xml',hosts:['www.sec.gov','sec.gov'],kind:'rss'},
 bls:{name:'BLS · статистика США',url:'https://www.bls.gov/feed/bls_latest.rss',hosts:['www.bls.gov','bls.gov'],kind:'rss'},
 whitehouse:{name:'Белый дом',url:'https://www.whitehouse.gov/feed/',hosts:['www.whitehouse.gov','whitehouse.gov'],kind:'rss'},
 register:{name:'Federal Register · решения президента',url:'https://www.federalregister.gov/api/v1/documents.json?conditions%5Btype%5D%5B%5D=PRESDOCU&order=newest&per_page=20&fields%5B%5D=title&fields%5B%5D=html_url&fields%5B%5D=publication_date',hosts:['www.federalregister.gov','federalregister.gov'],kind:'register'},
 coindesk:{name:'CoinDesk · СМИ',url:'https://www.coindesk.com/arc/outboundfeeds/rss/',hosts:['www.coindesk.com','coindesk.com'],kind:'rss'},
 bybit:{name:'Bybit · объявления',url:'https://api.bybit.com/v5/announcements/index?locale=en-US&limit=20',hosts:['announcements.bybit.com','www.bybit.com','bybit.com'],kind:'bybit'}
});
export const IDS=Object.freeze(Object.keys(FEEDS)), MIN=60000, DAY=86400000, MAX_EVENTS=48;
const num=x=>typeof x==='number'&&Number.isFinite(x);
const bytes=s=>s.length*4;
function plain(x,limit=260){
 if(typeof x!=='string')return '';
 return x.replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g,'$1').replace(/<[^>]*>/g,' ').replace(/&(#x[0-9a-f]+|#\d+|amp|lt|gt|quot|apos|nbsp);/gi,(m,k)=>{if(k[0]==='#'){const n=k[1].toLowerCase()==='x'?parseInt(k.slice(2),16):Number(k.slice(1));return Number.isInteger(n)&&n>=32&&n<=0x10ffff&&!(n>=0xd800&&n<=0xdfff)?String.fromCodePoint(n):' ';}return ({amp:'&',lt:'<',gt:'>',quot:'"',apos:"'",nbsp:' '})[k.toLowerCase()]||' ';}).replace(/[\x00-\x1f\x7f]/g,' ').replace(/\s+/g,' ').trim().slice(0,limit);
}
function safeLink(raw,feed){
 const s=plain(raw,900),m=s.match(/^https:\/\/([a-z0-9.-]+)(\/[^\s<>"'\\]*)$/i);
 if(!m||!feed.hosts.includes(m[1].toLowerCase()))return null;
 return s.split('#')[0].slice(0,900);
}
function timestamp(v,now){
 if(typeof v==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(v)){
   const t=Date.parse(v+'T00:00:00Z');return Number.isFinite(t)&&t<=now+DAY?{publishedAt:null,publishedDate:v}:null;
 }
 const t=typeof v==='number'?v:typeof v==='string'&&(/(?:GMT|UTC|[+-]\d{4}|Z|[+-]\d\d:\d\d)$/i.test(v.trim()))?Date.parse(v):NaN;
 return Number.isFinite(t)&&t>=Date.UTC(2009,0,1)&&t<=now+5*MIN?{publishedAt:t,publishedDate:null}:null;
}
export function topic(id,title){
 const s=title.toLowerCase();
 if(/\b(crypto(?:currency|currencies)?|bitcoin|ethereum|btc|ether|stablecoin|digital assets?|digital currenc|tokeniz|blockchain|spot etf)\b/.test(s))return 'Криптовалюты';
 if(/\b(tariffs?|trade (?:deal|agreement|policy|war|deficit)|duties|import restrictions?|export controls?|sanctions?)\b/.test(s))return 'Тарифы и торговля';
 if(/\b(fomc|monetary policy|interest rates?|federal funds|rate cut|rate hike|balance sheet|quantitative easing)\b/.test(s))return 'Ставки и ликвидность';
 if(id==='bls'||/\b(inflation|consumer price|producer price|payrolls?|employment|unemployment|gross domestic product|gdp)\b/.test(s))return 'Макроэкономика';
 if(id==='bybit'&&/\b(delist|delisting|suspend|suspension|maintenance|incident|security|outage|resumption)\b/.test(s))return 'Риск биржи';
 if(id==='bybit'&&/\b(listing|launch|upgrade)\b/.test(s))return 'Биржа';
 if(id==='sec')return 'Регулирование';
 if(id==='fed')return 'ФРС · прочее';
 if(id==='whitehouse'||id==='register')return 'Политика США';
 return 'Прочее';
}
const relevant=t=>!['Прочее','ФРС · прочее','Политика США','Биржа','Регулирование'].includes(t);
function item(id,title,link,date,now){
 const t=plain(title),u=safeLink(link,FEEDS[id]),d=timestamp(date,now);
 if(!t||!u||!d)return null;
 const category=topic(id,t);
 return {source:id,title:t,url:u,...d,topic:category,relevant:relevant(category)};
}
function field(block,tag){return block.match(new RegExp('<'+tag+'(?:\\s[^>]*)?>([\\s\\S]*?)<\/'+tag+'>','i'))?.[1]||'';}
export function parseFeed(id,raw,now=Date.now()){
 if(!Object.hasOwn(FEEDS,id))throw Error('Источник не разрешён');
 const def=FEEDS[id];let rows=[];
 if(def.kind==='rss'){
   if(typeof raw!=='string'||raw.length>1500000||!/<(?:rss|feed)(?:\s|>)/i.test(raw))throw Error('Ответ не является RSS/Atom');
   const parts=Array.from(raw.matchAll(/<(item|entry)(?:\s[^>]*)?>([\s\S]*?)<\/\1>/gi)).slice(0,80);
   if(!parts.length)throw Error('Лента не содержит записей');
   rows=parts.map(([,kind,x])=>item(id,field(x,'title'),field(x,'link')||x.match(/<link\b[^>]*\bhref=["']([^"']+)["']/i)?.[1],plain(field(x,'pubDate')||field(x,'published')||field(x,'updated')||field(x,'dc:date')),now));
 }else if(def.kind==='register'){
   if(!Array.isArray(raw?.results))throw Error('Неверный ответ реестра');
   rows=raw.results.slice(0,80).map(x=>item(id,x?.title,x?.html_url,x?.publication_date,now));
 }else{
   if(raw?.retCode!==0||!Array.isArray(raw?.result?.list))throw Error('Неверный ответ Bybit');
   rows=raw.result.list.slice(0,80).map(x=>item(id,x?.title,x?.url,x?.publishTime,now));
 }
 const unique=new Map();for(const x of rows)if(x&&!unique.has(x.url))unique.set(x.url,x);const out=[...unique.values()];
 if(!out.length)throw Error('Нет записей с проверяемой ссылкой и датой');
 return out;
}
export const empty=()=>({version:1,lastAttempt:0,lastSuccess:0,error:'',events:[]});
export function merge(prior,incoming,now){
 const old=prior||empty(),baseline=!old.lastSuccess;
 const seen=new Map(old.events.map(x=>[x.url,x]));
 for(const e of incoming){
   if(seen.has(e.url))continue;
   // First successful fetch is a historical baseline, not a live news signal.
   const fresh=e.publishedAt!==null&&now-e.publishedAt<=6*3600000&&now>=e.publishedAt;
   seen.set(e.url,{...e,seenAt:now,baseline,track:!baseline&&e.relevant&&fresh,reaction:{}});
 }
 const events=[...seen.values()].sort((a,b)=>b.seenAt-a.seenAt||(b.publishedAt||Date.parse(b.publishedDate+'T00:00:00Z'))-(a.publishedAt||Date.parse(a.publishedDate+'T00:00:00Z'))).slice(0,MAX_EVENTS);
 // A strict bound below the platform 64 KB per value, even with Unicode.
 while(events.length&&bytes(JSON.stringify(events))>53000)events.pop();
 return {version:1,lastAttempt:now,lastSuccess:now,error:'',events};
}
export function failed(prior,error,now){return {...(prior||empty()),lastAttempt:now,error:plain(error,140)||'Источник недоступен'};}
export function reaction(events,rows,anchor,now){
 // Baseline is close of minute immediately preceding first observation.
 // Outcomes use exact closed minute bars at +15/+60 min. No interpolation.
 const prices=new Map((rows||[]).filter(r=>Array.isArray(r)&&r.length===6&&num(r[0])&&num(r[4])&&r[0]<anchor&&r[4]>0).map(r=>[r[0],r[4]]));
 return events.map(e=>{
   if(!e.track)return e;
   const t=Math.floor(e.seenAt/MIN)*MIN,base=prices.get(t-MIN),r={...e.reaction};
   for(const m of [15,60]){
     const key='m'+m,end=t+m*MIN;
     if(r[key]!==undefined||anchor<end)continue;
     const last=prices.get(end-MIN),b=base||r.base;
     if(num(b)&&b>0&&num(last)&&last>0){r.base=b;r[key]=Math.round((last/b-1)*100000)/1000;}
     else if(now-e.seenAt>3*3600000)r[key]=null;
   }
   return {...e,reaction:r};
 });
}
export function summary(states,now){
 const sources=IDS.map((id,i)=>{const s=states[i]||empty();return {id,name:FEEDS[id].name,lastAttempt:s.lastAttempt,lastSuccess:s.lastSuccess,error:s.error,count:s.events.length,available:!!s.lastSuccess&&now-s.lastSuccess<=40*MIN&&!s.error};});
 const all=states.flatMap(s=>s?.events||[]),latest=all.filter(x=>x.publishedAt!==null?now-x.publishedAt<=7*DAY:Date.parse(x.publishedDate+'T00:00:00Z')>=now-8*DAY);
 const ranked=latest.sort((a,b)=>(b.publishedAt||Date.parse(b.publishedDate+'T00:00:00Z'))-(a.publishedAt||Date.parse(a.publishedDate+'T00:00:00Z')));
 const news=ranked.filter(x=>x.relevant),display=[...news.slice(0,18),...ranked.filter(x=>!x.relevant).slice(0,8)].sort((a,b)=>b.seenAt-a.seenAt||(b.publishedAt||0)-(a.publishedAt||0));
 const us=all.filter(x=>['whitehouse','register'].includes(x.source)&&x.relevant&&!x.baseline&&now-x.seenAt<=DAY);
 const measured=all.filter(x=>x.track&&num(x.reaction?.m60));
 return {at:now,sources,events:display,politicsObserved:us.length,measured:measured.length};
}
