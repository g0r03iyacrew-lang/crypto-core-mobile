import {rangeSnapshot} from './range_intelligence.js';
// Completed candles only. Observations are hypotheses, not trade signals.
export function liquiditySnapshot(candles,book=null,{window=48,depth=0.005}={}){
 if(!Number.isInteger(window)||window<2||window>1000||!Number.isFinite(depth)||depth<=0||depth>=1)throw new RangeError('Invalid parameters');
 const range=rangeSnapshot(candles,[window])[0];
 if(range.status!=='ready')return {status:'insufficient'};
 const last=candles.at(-1),history=candles.slice(-window-1,-1);
 const widths=history.map(c=>(c.high-c.low)/c.close).sort((a,b)=>a-b);
 const median=(widths[Math.floor((widths.length-1)/2)]+widths[Math.floor(widths.length/2)])/2;
 const expansion=median>0?(last.high-last.low)/last.close/median:null;
 const volumes=history.map(c=>c.volume);
 const validVolumes=volumes.every(v=>Number.isFinite(v)&&v>=0)&&Number.isFinite(last.volume)&&last.volume>=0;
 const avg=validVolumes?volumes.reduce((a,b)=>a+b,0)/window:0;
 const relativeVolume=avg>0?last.volume/avg:null;
 const event=range.sweep!=='none'?'sweep_'+range.sweep:range.breakout!=='none'?'breakout_'+range.breakout:'inside';
 return {status:'ready',range,event,expansion,relativeVolume,book:book?bookSnapshot(book,depth):null};
}
// Bids/asks: [price, quantity]. A single snapshot cannot establish absorption.
export function bookSnapshot(book,depth=0.005){
 if(!Number.isFinite(depth)||depth<=0||depth>=1)throw new RangeError('Invalid depth');
 const valid=side=>Array.isArray(side)&&side.length>0&&side.every(x=>Array.isArray(x)&&x.length>=2&&Number.isFinite(x[0])&&x[0]>0&&Number.isFinite(x[1])&&x[1]>0);
 if(!valid(book?.bids)||!valid(book?.asks))return {status:'invalid'};
 const bid=Math.max(...book.bids.map(x=>x[0])),ask=Math.min(...book.asks.map(x=>x[0]));
 if(bid>=ask)return {status:'crossed'};
 const mid=(bid+ask)/2;
 const b=book.bids.filter(x=>x[0]>=mid*(1-depth)).reduce((a,x)=>a+x[0]*x[1],0);
 const a=book.asks.filter(x=>x[0]<=mid*(1+depth)).reduce((a,x)=>a+x[0]*x[1],0);
 return {status:'ready',mid,spreadBps:10000*(ask-bid)/mid,bidNotional:b,askNotional:a,imbalance:b+a>0?(b-a)/(b+a):null,depth};
}
