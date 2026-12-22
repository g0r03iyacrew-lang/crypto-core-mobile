/* CRYPTO CORE | public read-only market adapter. No authentication, account or order endpoints. */
'use strict';
globalThis.Market36=(()=>{
const SOURCES=Object.freeze({
 global:Object.freeze({name:'Bybit Global',url:'https://api.bybit.com',kind:'bybit'}),
 eu:Object.freeze({name:'Bybit EU',url:'https://api.bybit.eu',kind:'bybit'}),
 binance:Object.freeze({name:'Binance Spot',url:'https://data-api.binance.vision',kind:'binance'})
});
const PATHS={bybit:new Set(['/v5/market/time','/v5/market/tickers','/v5/market/kline','/v5/market/orderbook']),binance:new Set(['/api/v3/time','/api/v3/ticker/24hr','/api/v3/klines','/api/v3/depth'])};
const STEP=300000, finite=x=>x!==null&&x!==''&&x!==undefined&&Number.isFinite(Number(x))?Number(x):NaN;
const validSymbol=s=>/^[A-Z0-9]{2,12}USDT$/.test(s);
function make(source,fetcher=globalThis.fetch,minutes=5){
 if(![1,5,60,240].includes(minutes))throw Error('Неподдерживаемый таймфрейм');const step=minutes*60000,binInterval={1:'1m',5:'5m',60:'1h',240:'4h'}[minutes];
 if(!Object.hasOwn(SOURCES,source))throw Error('Неизвестный источник');
 const config=SOURCES[source],by=config.kind==='bybit';
 async function get(path,params={},signal){
  if(!PATHS[config.kind].has(path))throw Error('Доступ разрешён только к публичному рынку');
  const controller=new AbortController(),cancel=()=>controller.abort();
  if(signal?.aborted)throw Error('Запрос отменён');
  signal?.addEventListener('abort',cancel,{once:true});const timer=setTimeout(cancel,14000);
  try{
   const url=new URL(path,config.url);for(const [k,v] of Object.entries(params))url.searchParams.set(k,String(v));
   let r;try{r=await fetcher(url.href,{method:'GET',credentials:'omit',cache:'no-store',redirect:'error',referrerPolicy:'no-referrer',signal:controller.signal})}catch(e){if(signal?.aborted)throw Error('Запрос отменён');throw Error('Нет доступа к '+config.name+' (сеть, CORS или регион)');}
   if(!r.ok)throw Error(config.name+' HTTP '+r.status+(r.status===429?' · лимит запросов':''));
   let j;try{j=await r.json()}catch{throw Error('Биржа вернула не JSON')}
   if(by){if(j?.retCode!==0)throw Error(config.name+' API '+String(j?.retCode??'—'));return {result:j.result,time:finite(j.time)}}
   if(j?.code!==undefined&&Number(j.code)<0)throw Error(config.name+' API '+String(j.code));
   return j;
  }finally{clearTimeout(timer);signal?.removeEventListener('abort',cancel);}
 }
 async function time(signal){const a=await get(by?'/v5/market/time':'/api/v3/time',{},signal),t=by?(finite(a.result?.timeSecond)*1000||a.time):finite(a.serverTime);if(!Number.isFinite(t)||t<1e12||Math.abs(t-Date.now())>600000)throw Error('Время биржи недоступно или часы устройства отличаются более чем на 10 минут');return t;}
 async function tickers(symbols,signal){
  if(!symbols.every(validSymbol))throw Error('Некорректная пара');
  const x=await get(by?'/v5/market/tickers':'/api/v3/ticker/24hr',by?{category:'spot'}:{symbols:JSON.stringify(symbols)},signal),list=by?x.result?.list:x;
  if(!Array.isArray(list))throw Error('Некорректные котировки');
  const received=Date.now(),out={};
  for(const a of list){if(!symbols.includes(a.symbol))continue;const p=finite(a.lastPrice),change=finite(by?a.price24hPcnt:a.priceChangePercent)*(by?100:1),volume=finite(by?a.turnover24h:a.quoteVolume),bid=finite(by?a.bid1Price:a.bidPrice),ask=finite(by?a.ask1Price:a.askPrice),at=by?x.time:finite(a.closeTime);
    if(!(p>0)||!Number.isFinite(at)||Math.abs(received-at)>120000)continue;out[a.symbol]={price:p,change,volume,bid,ask,at};
  }
  if(!Object.keys(out).length)throw Error('Нет свежих котировок');
  return out;
 }
 async function candles(symbol,end,limit,signal){
  if(!validSymbol(symbol)||!Number.isInteger(limit)||limit<1||limit>1000||!Number.isFinite(end))throw Error('Некорректный запрос свечей');
  const x=await get(by?'/v5/market/kline':'/api/v3/klines',by?{category:'spot',symbol,interval:minutes,end,limit}:{symbol,interval:binInterval,endTime:end,limit},signal);
  if(by&&x.result?.symbol!==symbol)throw Error('История относится к другой паре');
  const list=by?x.result?.list:x;if(!Array.isArray(list))throw Error('Некорректная история');
  const rows=list.map(a=>a.slice(0,6).map(finite)).filter(a=>a[0]<=end).sort((a,b)=>a[0]-b[0]);return rows;
 }
 async function history(symbol,anchor,count,previous=[],signal,progress=()=>{}){
  if(!Number.isInteger(count)||count<1||count>(minutes===1?43200:12960)||anchor%step)throw Error('Некорректный интервал');
  const first=anchor-count*step,map=new Map(previous.filter(a=>a[0]>=first&&a[0]<anchor).map(a=>[a[0],a]));
  // Fetch only missing contiguous segments, backwards, excluding current open candle.
  let t=anchor-step;
  while(t>=first){if(signal?.aborted)throw Error('Запрос отменён');if(map.has(t)){t-=step;continue;}
   let missing=1;while(missing<1000&&t-missing*step>=first&&!map.has(t-missing*step))missing++;
   const batch=await candles(symbol,t+step-1,missing,signal);
   if(!batch.some(x=>x[0]===t))throw Error('Не получена последняя требуемая свеча: '+new Date(t).toLocaleString('ru-RU'));
   for(const a of batch)if(a[0]>=first&&a[0]<=t)map.set(a[0],a);
   progress(map.size,count);if(batch.length<missing)throw Error('Биржа вернула только часть нужной истории');
  }
  const rows=Array.from(map.values()).sort((a,b)=>a[0]-b[0]);if(rows.length!==count||rows[0][0]!==first||rows.at(-1)[0]!==anchor-step)throw Error('История неполная');return rows;
 }
 async function depth(symbol,signal){
  if(!validSymbol(symbol))throw Error('Некорректная пара');
  const started=Date.now();const x=await get(by?'/v5/market/orderbook':'/api/v3/depth',by?{category:'spot',symbol,limit:50}:{symbol,limit:50},signal),d=by?x.result:x;
  if(by&&d?.s!==symbol)throw Error('Стакан другой пары');
  const parse=a=>{if(!Array.isArray(a)||!a.length)throw Error('Пустой стакан');const p=a.map(r=>r.map(finite));if(!p.every(r=>r[0]>0&&r[1]>=0))throw Error('Некорректный стакан');return p};
  const b=parse(by?d.b:d.bids),a=parse(by?d.a:d.asks),bid=b[0][0],ask=a[0][0];if(ask<bid)throw Error('Пересечённый стакан');if(!b.every((r,i)=>!i||r[0]<b[i-1][0])||!a.every((r,i)=>!i||r[0]>a[i-1][0]))throw Error('Неверный порядок уровней стакана');
  const mid=(bid+ask)/2,bs=b.filter(r=>r[0]>=mid*.995).reduce((s,r)=>s+r[0]*r[1],0),as=a.filter(r=>r[0]<=mid*1.005).reduce((s,r)=>s+r[0]*r[1],0);
  const ts=by?finite(d.ts):Date.now();if(!Number.isFinite(ts)||Math.abs(ts-Date.now())>120000)throw Error('Стакан устарел');
  return {bid,ask,spread:(ask-bid)/mid*100,bs,as,imbalance:bs+as?bs/(bs+as):null,ts,bCount:b.length,aCount:a.length,bids:b,asks:a,source,symbol,received:Date.now(),latency:Date.now()-started,exchangeTimestamp:by};
 }
 return Object.freeze({time,tickers,history,candles,depth});
}
return Object.freeze({make,SOURCES,STEP});
})();
