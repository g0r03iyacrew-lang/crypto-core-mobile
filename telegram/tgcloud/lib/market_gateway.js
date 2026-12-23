// Strict public-market relay. No arbitrary URLs, authentication, accounts or orders.
import {SOURCES,validMarket} from './public-market.js';
const list='BTC ETH SOL BNB XRP ADA DOGE AVAX LINK DOT LTC BCH UNI NEAR ATOM APT SUI FIL ARB OP'.split(' ').map(x=>x+'USDT');
const pairs=new Set(list),obj=x=>x!==null&&typeof x==='object'&&!Array.isArray(x);
const int=(x,min,max)=>typeof x==='string'&&/^\d+$/.test(x)&&Number.isSafeInteger(Number(x))&&Number(x)>=min&&Number(x)<=max;
const exact=(x,keys)=>obj(x)&&Object.keys(x).length===keys.length&&keys.every(k=>Object.hasOwn(x,k)&&typeof x[k]==='string');
export function requestFor(input,now=Date.now()){
 if(!obj(input)||Object.keys(input).length!==3||typeof input.source!=='string'||!Object.hasOwn(SOURCES,input.source)||typeof input.path!=='string'||!obj(input.params))throw Error('Некорректный запрос рынка');
 const {source,path,params:p}=input,by=source!=='binance';let kind,params={};
 const invalid=()=>{throw Error('Запрос рынка не разрешён');};
 const validPair=s=>validMarket({source,symbol:s});
 if(path===(by?'/v5/market/time':'/api/v3/time')){if(!exact(p,[]))invalid();kind='time';}
 else if(path===(by?'/v5/market/tickers':'/api/v3/ticker/24hr')){kind='tickers';if(by){if(!exact(p,['category'])||p.category!=='spot')invalid();params={category:'spot'};}else{if(!exact(p,['symbols'])||p.symbols.length>300)invalid();let a;try{a=JSON.parse(p.symbols)}catch{invalid();}if(!Array.isArray(a)||a.length<1||a.length>20||new Set(a).size!==a.length||!a.every(validPair))invalid();params={symbols:JSON.stringify(a)};}}
 else if(path===(by?'/v5/market/orderbook':'/api/v3/depth')){kind='book';if(!exact(p,by?['category','symbol','limit']:['symbol','limit'])||by&&p.category!=='spot'||!validPair(p.symbol)||p.limit!=='50')invalid();params=by?{category:'spot',symbol:p.symbol,limit:50}:{symbol:p.symbol,limit:50};}
 else if(path===(by?'/v5/market/kline':'/api/v3/klines')){kind='candles';const end=by?'end':'endTime';if(!exact(p,by?['category','symbol','interval',end,'limit']:['symbol','interval',end,'limit'])||by&&p.category!=='spot'||!validPair(p.symbol)||!(by?['1','5','60','240']:['1m','5m','1h','4h']).includes(p.interval)||!int(p.limit,1,1000)||!int(p[end],now-((p.interval==='240'||p.interval==='4h')?735:366)*86400000,now+60000))invalid();params=by?{category:'spot',symbol:p.symbol,interval:p.interval,end:Number(p.end),limit:Number(p.limit)}:{symbol:p.symbol,interval:p.interval,endTime:Number(p.endTime),limit:Number(p.limit)};}
 else invalid();
 const query=Object.entries(params).map(([k,v])=>encodeURIComponent(k)+'='+encodeURIComponent(String(v))).join('&');
 return{source,kind,url:SOURCES[source]+path+(query?'?'+query:''),params,by};
}
const pick=(x,keys)=>Object.fromEntries(keys.filter(k=>Object.hasOwn(x,k)).map(k=>[k,x[k]]));
function trim(body,r){
 // Keep actual exchange timestamps, return codes, identifiers and original values.
 if(r.by){if(!obj(body))throw Error('Некорректный ответ Bybit');if(body.retCode!==0)return pick(body,['retCode','retMsg','time']);const x=body.result;if(!obj(x))throw Error('Нет данных Bybit');let result=x;
  if(r.kind==='tickers'){if(!Array.isArray(x.list))throw Error('Нет котировок');result={...pick(x,['category']),list:x.list.filter(a=>obj(a)&&pairs.has(a.symbol)).map(a=>pick(a,['symbol','lastPrice','price24hPcnt','turnover24h','bid1Price','ask1Price']))};}
  if(r.kind==='candles'){if(!Array.isArray(x.list))throw Error('Нет свечей');result={...pick(x,['category','symbol']),list:x.list.map(a=>Array.isArray(a)?a.slice(0,6):a)};}
  if(r.kind==='book')result=pick(x,['s','b','a','ts','u','seq','cts']);
  if(r.kind==='time')result=pick(x,['timeSecond','timeNano']);return{...pick(body,['retCode','retMsg','time']),result};
 }
 if(obj(body)&&Number(body.code)<0)return pick(body,['code','msg']);
 if(r.kind==='tickers'){if(!Array.isArray(body))throw Error('Нет котировок');const wanted=new Set(JSON.parse(r.params.symbols));return body.filter(a=>obj(a)&&wanted.has(a.symbol)).map(a=>pick(a,['symbol','lastPrice','priceChangePercent','quoteVolume','bidPrice','askPrice','closeTime']));}
 if(r.kind==='candles'){if(!Array.isArray(body))throw Error('Нет свечей');return body.map(a=>Array.isArray(a)?a.slice(0,6):a);}
 if(!obj(body))throw Error('Некорректный ответ Binance');return r.kind==='time'?pick(body,['serverTime']):pick(body,['lastUpdateId','bids','asks']);
}
export async function relay(input,fetcher,now=Date.now()){
 const req=requestFor(input,now);const response=await fetcher(req.url,{method:'GET',redirect:'error'});if(!response.ok)return{status:response.status,body:null};const body=trim(await response.json(),req);return{status:200,body};
}
