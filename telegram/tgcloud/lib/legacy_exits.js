// No indicators, training, new entries or history requests. Only original 4.x
// exit prices and accounting for positions already open when upgrading.
import {Paper38 as P} from './paper.js';
import {market} from './public-market.js';

function lanes(a){return Object.entries(a?.lanes||{}).filter(([,l])=>l?.paper?.wallets?.manual?.position);}
export function pendingExits(p){return lanes(p).length+lanes(p.training).length;}
export async function finishLegacy(row,fetcher,save,now=Date.now){
 const p=row.state.portfolio;
 if(row.state.version!==1||!pendingExits(p))return;
 const b=await market(p.market,fetcher,now).depth(),at=now();
 if(!P.fresh(b,p.market.source,p.market.symbol,at))return;
 let changed=false;
 for(const a of [p,p.training]){
  if(b.received<=a.lastFillBook)continue;
  for(const [id,l] of lanes(a)){
   const pos=l.paper.wallets.manual.position,reason=P.findExit(pos,b,at);
   if(!reason)continue;
   const pnl=P.close(l.paper,'manual',b,at,reason),rec=l.paper.log.at(-1);
   Object.assign(rec,{rule:pos.rule,reportAnchor:pos.reportAnchor,profile:id});
   if(a===p.training)Object.assign(rec,{experimental:true,returnPct:pnl/pos.cost*100});
   a.lastFillBook=a.lastBook=b.received;
   l.decision='Закрыто · '+reason;changed=true;
   break;
  }
 }
 if(changed)await save(row,row.state);
}
