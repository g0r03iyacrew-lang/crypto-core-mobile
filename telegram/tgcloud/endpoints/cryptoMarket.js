import {fetch,cache,EndpointError} from 'sdk';
import {effectiveOwner} from '../lib/owner_link.js';
import {requestFor,relay} from '../lib/market_gateway.js';
// Public data only, but the platform must verify a real Telegram session.
// Once the owner is configured, only the owner may consume this app's gateway quota.
export default async function(input,ctx){
 const uid=ctx?.initData?.user?.id;if(!Number.isSafeInteger(uid)||uid<=0)throw new EndpointError('Откройте приложение через Telegram-бота.');
 const registered=await effectiveOwner();if(registered&&uid!==registered)throw new EndpointError('Рыночный сервер доступен владельцу CRYPTO CORE.');
 try{requestFor(input);}catch(e){throw new EndpointError('Некорректный запрос публичного рынка.');}
 try{
  const minute=Math.floor(Date.now()/60000),n=await cache.incr('cc-market-user:'+uid+':'+minute,1,{ttl:90});
  if(n>150)throw new EndpointError('Лимит рыночных запросов. Повторите через минуту.');
  const total=await cache.incr('cc-market-total:'+minute,1,{ttl:90});if(total>300)throw new EndpointError('Рыночный сервер занят. Повторите через минуту.');
 }catch(e){if(e instanceof EndpointError)throw e;throw new EndpointError('Недоступен контроль лимитов сервера.');}
 try{return await relay(input,fetch);}catch(e){throw new EndpointError('Сервер не получил корректный ответ выбранной биржи.');}
}
