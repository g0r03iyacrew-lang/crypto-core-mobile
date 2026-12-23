import {Strategy40 as S} from './strategy.js';
import {Portfolio40 as A} from './portfolio.js';
import {Research41 as R} from './research.js';
import {validMarket} from './public-market.js';
const clone=x=>JSON.parse(JSON.stringify(x));
export const profiles=S.PROFILES;
const lanesOpen=x=>S.PROFILES.some(p=>!!x?.lanes?.[p.id]?.paper?.wallets?.manual?.position);
export function active(s){return !!(s?.portfolio?.enabled||s?.portfolio?.training?.enabled||lanesOpen(s?.portfolio)||lanesOpen(s?.portfolio?.training));}
export function validate(s){if(!s||s.version!==1||!Number.isInteger(s.cursor)||s.cursor<0||s.cursor>3||!validMarket(s.portfolio?.market)||!s.status||typeof s.status!=='object')throw Error('Повреждён серверный счёт');A.validate(s.portfolio);R.validate(s.portfolio.training,s.portfolio.market);if(!A.match(s.portfolio.training,s.portfolio.market))throw Error('Рынки портфелей не совпадают');return s;}
function envelope(portfolio){return validate({version:1,cursor:0,portfolio,status:{lastAttempt:0,lastBook:0,problem:'Ожидает запуска',history:{}}});}
export function fresh(m,now=Date.now()){if(!validMarket(m))throw Error('Выберите поддерживаемый рынок');const p=A.create(now);A.bind(p,m);p.training=R.create(now);A.bind(p.training,m);return envelope(p);}
export function migrate(raw,now=Date.now()){
 if(!raw||JSON.stringify(raw).length>800000)throw Error('Слишком большой портфель; сохраните журнал локально');const p=clone(raw);if(!validMarket(p.market)||p.enabled||p.training?.enabled||lanesOpen(p)||lanesOpen(p.training))throw Error('Перед переносом остановите оба портфеля и закройте позиции');
 // Reports are not trusted from a device import; historical checks must be recalculated.
 for(const a of [p,p.training].filter(Boolean))for(const lane of S.PROFILES){const l=a.lanes?.[lane.id];if(!l)throw Error('Нет профиля '+lane.id);l.report=null;delete l.previousReport;l.lastAnchor=Math.floor(now/lane.step)*lane.step;l.decision='Импортировано · требуется новая проверка';}
 delete p.previousScalpReport;delete p.exported;delete p.exportedAt;p.training??=R.create(now);A.bind(p.training,p.market);p.enabled=false;p.training.enabled=false;return envelope(p);
}
export function control(s,action,now=Date.now()){validate(s);const p=s.portfolio;switch(action){case 'startResearch':A.start(p.training,p.market,now);break;case 'startStrict':A.start(p,p.market,now);break;case 'pause':A.stop(p);A.stop(p.training);break;default:throw Error('Неизвестная команда');}return validate(s);}
export function applyBatchObservation(s,histories,clock,book,now,priority={}){
 validate(s);const p=s.portfolio,r=p.training,c={...p.market,clock,book,histories,priority};
 for(const profile of profiles){const h=histories[profile.id];if(h&&!h.live){if(p.enabled)A.accept(p,profile,h,c,now);if(r.enabled)R.accept(r,profile,h,c,now);}}
 // One tick per portfolio, not per horizon: exits and liquidity limits retain priority.
 A.tick(p,c,now);R.tick(r,c,now);return validate(s);
}
export function applyObservation(s,profile,h,clock,book,now){return applyBatchObservation(s,h?{[profile.id]:h}:{},clock,book,now);}
export function overview(s){validate(s);const p=s.portfolio,now=Date.now(),view=a=>{const t=A.totals(a,null,now);return{enabled:a.enabled,cash:t.cash,realized:t.realized,closed:t.closed,open:t.open,fees:t.fees,dd:a.dd,lanes:S.PROFILES.map(q=>{const l=a.lanes[q.id],w=l.paper.wallets.manual;return{id:q.id,name:q.name,decision:l.decision,cash:w.cash,realized:w.realized,closed:w.closed,position:w.position?{price:w.position.price,stop:w.position.stop,take:w.position.take,due:w.position.due}:null,report:!!l.report,reportCurrent:!!l.report&&l.report.period===S.period(q,Math.floor((now-5000)/q.step)*q.step)&&l.report.anchor<=Math.floor((now-5000)/q.step)*q.step,reportAnchor:l.report?.anchor||0,allowed:typeof l.report?.allowed==='boolean'?l.report.allowed:null,ranking:l.report?.ranks?l.report.ranks.map(x=>({id:x.id,name:R.names[x.id],trainN:x.trainN,tuneN:x.tuneN,trainMean:x.trainMean,tuneMean:x.tuneMean,prior:x.prior})):null};})};};return{market:p.market,status:s.status,research:view(p.training),strict:view(p),active:active(s)};}
