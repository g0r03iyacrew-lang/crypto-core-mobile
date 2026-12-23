import {EndpointError} from 'sdk';
import {linkOwner} from '../lib/owner_link.js';
import {get,create} from '../lib/db-state.js';
import {fresh,control,overview} from '../lib/state.js';
import {validMarket} from '../lib/public-market.js';
// Only Telegram-verified IDs, an unguessable expiring code, and atomic first binding.
// A new account is created only on the explicit "link and start" action.
export default async function(input,ctx){
 const uid=ctx?.initData?.user?.id;if(!input||typeof input.start!=='boolean'||input.start&&!validMarket(input.market))throw new EndpointError('Выберите рынок.');
 let status;try{status=await linkOwner(uid,input.code);}catch(e){if(e instanceof EndpointError)throw e;throw new EndpointError('Не удалось проверить код. Повторите позже.');}
 if(status!=='linked'&&status!=='already')throw new EndpointError(status==='expired'?'Срок кода истёк. Запросите новый код.':status==='occupied'?'Владелец уже привязан.':status==='bad_session'?'Откройте приложение через Telegram.':'Неверный код привязки.');
 let row=await get(uid);if(row)return{exists:true,...overview(row.state)};
 if(input.start){try{const s=fresh(input.market);control(s,'startResearch');await create(uid,s);return{exists:true,...overview(s)};}catch{row=await get(uid);if(row)return{exists:true,...overview(row.state)};throw new EndpointError('Владелец привязан, но счёт пока не создан. Нажмите «Обновить сервер», затем «Создать серверный счёт».');}}
 return{exists:false};
}
