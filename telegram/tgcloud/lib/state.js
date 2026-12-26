import {validMarket} from './public-market.js';
// 4.x remains readable so existing wallets and their audit records are preserved.
export function validate(s){
 if(![1,2].includes(s?.version)||!validMarket(s?.portfolio?.market))throw Error('Повреждён серверный счёт');
 if(s.version===1&&(!s.portfolio.lanes||!s.portfolio.training?.lanes))throw Error('Нет портфеля 4.x');
 return s;
}
export function fresh(m){
 return validate({version:2,portfolio:{market:{source:m.source,symbol:'BTCUSDT'}}});
}
