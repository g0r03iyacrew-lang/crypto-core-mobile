import {EndpointError} from 'sdk';
import {linkOwner} from '../lib/owner_link.js';
import {get} from '../lib/db-state.js';
// Only Telegram-verified IDs, an unguessable expiring code, and atomic first binding.
// Pairing alone never starts a test.
export default async function(input,ctx){
 const uid=ctx?.initData?.user?.id;if(typeof input?.code!=='string')throw new EndpointError('Введите код.');
 let status;try{status=await linkOwner(uid,input.code);}catch(e){if(e instanceof EndpointError)throw e;throw new EndpointError('Не удалось проверить код. Повторите позже.');}
 if(status!=='linked'&&status!=='already')throw new EndpointError(status==='expired'?'Срок кода истёк. Запросите новый код.':status==='occupied'?'Владелец уже привязан.':status==='bad_session'?'Откройте приложение через Telegram.':'Неверный код привязки.');
 return {exists:!!(await get(uid))};
}
