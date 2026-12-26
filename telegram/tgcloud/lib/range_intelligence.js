// Input: completed chronological candles, numeric high/low/close.
export function rangeSnapshot(candles,windows=[12,48,288]){
 if(!Array.isArray(candles)||!candles.length)throw new RangeError('No candles');
 if(candles.some(c=>![c.high,c.low,c.close].every(Number.isFinite)||c.low<=0||c.high<c.low||c.close<c.low||c.close>c.high))throw new RangeError('Invalid candle');
 const price=candles.at(-1).close;
 return windows.map(n=>{
  if(!Number.isInteger(n)||n<2||candles.length<n+1)return {n,status:'insufficient'};
  const history=candles.slice(-n-1,-1);
  const low=Math.min(...history.map(c=>c.low)),high=Math.max(...history.map(c=>c.high));
  const width=high-low;
  const last=candles.at(-1);
  return {n,status:'ready',low,high,widthPct:100*width/price,location:width?(price-low)/width:null,
   breakout:price>high?'up':price<low?'down':'none',
   sweep: price>=low&&price<=high&&last.high>high&&last.low<low?'both':last.high>high&&price<=high&&price>=low?'upper':last.low<low&&price>=low&&price<=high?'lower':'none'};
 });
}
