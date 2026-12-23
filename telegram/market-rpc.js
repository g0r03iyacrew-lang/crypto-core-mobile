/* Cloud build only: all public market requests go through Telegram Serverless. */
'use strict';
globalThis.CryptoMarketRPC=(()=>{
 const origins=Object.freeze({'https://api.bybit.com':'global','https://api.bybit.eu':'eu','https://data-api.binance.vision':'binance'});
 function fetchMarket(raw,options={}){
  return new Promise((resolve,reject)=>{
   let u;try{u=new URL(raw);}catch{reject(Error('Некорректный запрос рынка'));return;}
   const source=origins[u.origin],signal=options.signal;if(!source||u.username||u.password||u.hash||options.method!=='GET'){reject(Error('Разрешён только публичный рынок'));return;}
   if(signal?.aborted){reject(Error('Запрос отменён'));return;}
   const tg=globalThis.Telegram?.WebApp;if(!tg?.initData||typeof tg.Serverless?.call!=='function'){reject(Error('Откройте CRYPTO CORE из Telegram-бота для доступа к рынку'));return;}
   const params=Object.fromEntries(u.searchParams);if(Object.keys(params).length!==Array.from(u.searchParams).length){reject(Error('Некорректные параметры'));return;}
   let done=false;const finish=(error,result)=>{if(done)return;done=true;signal?.removeEventListener('abort',cancel);error?reject(error):resolve(result);};const cancel=()=>finish(Error('Запрос к Telegram отменён или истекло время ожидания'));signal?.addEventListener('abort',cancel,{once:true});
   try{tg.Serverless.call('cryptoMarket',{source,path:u.pathname,params},(err,data)=>{
    if(err){finish(Error(err.message||'Ошибка Telegram Serverless'));return;}
    if(!data||!Number.isInteger(data.status)||data.status<100||data.status>599){finish(Error('Некорректный ответ сервера'));return;}
    finish(null,{ok:data.status>=200&&data.status<300,status:data.status,json:async()=>data.body});
   });}catch(e){finish(Error(e?.message||'Ошибка Telegram Serverless'));}
  });
 }
 return Object.freeze({fetch:fetchMarket});
})();
