import {fetch} from 'sdk';
import {owner} from '../lib/db-state.js';
import {market,validMarket} from '../lib/public-market.js';
import {Paper38 as P} from '../lib/paper.js';
export default async function(input,ctx){await owner(ctx);if(!validMarket(input?.market))return{ok:false,message:'Выберите поддерживаемый рынок'};try{const a=market(input.market,fetch),clock=await a.time(),book=await a.depth();return{ok:P.fresh(book,input.market.source,input.market.symbol,Date.now()),clock,bookAt:book.received,bid:book.bid,ask:book.ask};}catch(e){return{ok:false,message:String(e.message).slice(0,180)};}}
