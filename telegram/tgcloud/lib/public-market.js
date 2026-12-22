// Telegram Serverless compatible, no browser APIs, credentials or private paths.
export const SOURCES=Object.freeze({global:'https://api.bybit.com',eu:'https://api.bybit.eu',binance:'https://data-api.binance.vision'});
const SYMBOLS=new Set('BTC ETH SOL BNB XRP ADA DOGE AVAX LINK DOT LTC BCH UNI NEAR ATOM APT SUI FIL ARB OP'.split(' ').map(x=>x+'USDT'));
export const validMarket=m=>!!(m&&Object.hasOwn(SOURCES,m.source)&&SYMBOLS.has(m.symbol));
const finite=x=>x!==null&&x!==''&&x!==undefined&&Number.isFinite(Number(x))?Number(x):NaN;
export function market(m,fetcher,now=Date.now){
 if(!validMarket(m))throw Error('Источник или пара не поддерживаются');const {source,symbol}=m,by=source!=='binance';
 async function get(kind,params={}){
 const paths=by?{time:'/v5/market/time',book:'/v5/market/orderbook',rows:'/v5/market/kline'}:{time:'/api/v3/time',book:'/api/v3/depth',rows:'/api/v3/klines'};
 const query=Object.entries(params).map(([k,v])=>encodeURIComponent(k)+'='+encodeURIComponent(String(v))).join('&');
 const r=await fetcher(SOURCES[source]+paths[kind]+(query?'?'+query:''),{method:'GET',redirect:'error'});if(!r.ok)throw Error('Биржа HTTP '+r.status);const j=await r.json();if(by&&j?.retCode!==0)throw Error('Bybit API '+String(j?.retCode??'—'));if(!by&&j?.code<0)throw Error('Binance API '+j.code);return by?j.result:j;
 }
 async function time(){const j=await get('time'),t=by?finite(j?.timeSecond)*1000:finite(j?.serverTime);if(!Number.isFinite(t)||Math.abs(now()-t)>10000)throw Error('Нет надёжного времени биржи');return t;}
 async function depth(){const start=now(),j=await get('book',by?{category:'spot',symbol,limit:50}:{symbol,limit:50});if(by&&j?.s!==symbol)throw Error('Неверная пара стакана');const parse=a=>{if(!Array.isArray(a)||!a.length)throw Error('Пустой стакан');return a.map(r=>r.map(finite));};const bids=parse(by?j.b:j.bids),asks=parse(by?j.a:j.asks),received=now();return{source,symbol,bids,asks,bid:bids[0][0],ask:asks[0][0],received,ts:by?finite(j.ts):received,latency:received-start};}
 async function candles(p,start,end){const count=(end-start)/p.step;if(!Number.isInteger(count)||count<1||count>300)throw Error('Неверный диапазон');const j=await get('rows',by?{category:'spot',symbol,interval:p.minutes,end:end-1,limit:count}:{symbol,interval:({1:'1m',5:'5m',60:'1h',240:'4h'})[p.minutes],startTime:start,endTime:end-1,limit:count});if(by&&j?.symbol!==symbol)throw Error('История другой пары');const list=by?j?.list:j;if(!Array.isArray(list))throw Error('Нет свечей');const rows=list.map(r=>r.slice(0,6).map(finite)).sort((a,b)=>a[0]-b[0]);verifyRows(rows,p,start,end);return rows;}
 return {time,depth,candles};
}
export function verifyRows(rows,p,start,end){if(!Array.isArray(rows)||rows.length!==(end-start)/p.step||!rows.every((r,i)=>Array.isArray(r)&&r.length===6&&r.every(Number.isFinite)&&r[0]===start+i*p.step&&Math.min(...r.slice(1,5))>0&&r[2]>=Math.max(r[1],r[4])&&r[3]<=Math.min(r[1],r[4])&&r[3]<=r[2]&&r[5]>=0))throw Error('Неполная или повреждённая история');return rows;}
