/* Autonomous PAPER account only. The existing three lab wallets are untouched. */
'use strict';
globalThis.Auto39=(()=>{
 const P=Paper38,S=Strategy39;
 function create(cfg=S.defaults,now=Date.now()){cfg=S.config(cfg);return{schema:1,revision:0,created:now,paper:P.create(cfg,now),market:null,enabled:false,report:null,lastAnchor:0,observed:0,decision:'Ожидает запуска',lastBook:0};}
 function valid(s){if(!s||s.schema!==1||!Number.isInteger(s.revision)||s.revision<0||typeof s.enabled!=='boolean'||typeof s.decision!=='string'||!Number.isFinite(s.lastAnchor)||!Number.isInteger(s.observed)||s.observed<0||!Number.isFinite(s.lastBook))throw Error('Повреждён журнал автопилота');P.validState(s.paper);S.config(s.paper.cfg);if(s.market&&(!['global','eu','binance'].includes(s.market.source)||!/^([A-Z0-9]{2,12})USDT$/.test(s.market.symbol)))throw Error('Повреждён рынок автопилота');if(s.report&&(!s.market||s.report.source!==s.market.source||s.report.symbol!==s.market.symbol||!Number.isFinite(s.report.anchor)||typeof s.report.allowed!=='boolean'||!Array.isArray(s.report.candidates)))throw Error('Повреждён контроль автопилота');return s;}
 function match(s,c){return !!(s.market&&s.market.source===c.source&&s.market.symbol===c.symbol);}
 function start(s,c,now){if(s.market&&!match(s,c))throw Error('Автопилот закреплён за другим рынком. Для нового рынка создайте новый эксперимент');if(s.enabled)return false;s.market={source:c.source,symbol:c.symbol};s.enabled=true;s.lastAnchor=Math.max(s.lastAnchor,Math.floor(now/S.STEP)*S.STEP,c.anchor||0);s.decision='Входы включены; только новые закрытые свечи';return true;}
 function stop(s){s.enabled=false;s.decision='Новые входы на паузе; открытая позиция контролируется';return true;}
 function riskState(s,now){const w=s.paper.wallets.manual,logs=s.paper.log,d=S.day(now),dayPnl=logs.filter(x=>x.kind==='sell'&&S.day(x.at)===d).reduce((a,x)=>a+x.pnl,0),entries=logs.filter(x=>x.kind==='buy'&&S.day(x.at)===d).length,lastLoss=logs.findLast(x=>x.kind==='sell'&&x.pnl<0)?.at||0;return{cash:w.cash,peak:w.peak,cap:s.paper.cfg.capital,dayPnl,entries,lastLoss};}
 function mark(s,b,now){const w=s.paper.wallets.manual,v=P.equity(s.paper,'manual',b,now);if(v===null)return false;const peak=Math.max(w.peak,v),dd=Math.max(w.drawdown,(peak-v)/peak),changed=peak!==w.peak||dd!==w.drawdown;w.peak=peak;w.drawdown=dd;if(changed)w.marks++;return changed;}
 function stopPosition(s,c,now,why='manual'){const p=s.paper.wallets.manual.position;if(!p)throw Error('Нет открытой позиции');const pnl=P.close(s.paper,'manual',c.book,now,why);mark(s,c.book,now);s.decision='Позиция закрыта: '+(why==='horizon'?'срок истёк':why==='stop'?'стоп':why==='take'?'цель':'вручную');return pnl;}
 function ready(c,now){return !!(c.historyFresh&&Array.isArray(c.rows)&&c.rows.length===S.N&&c.rows.at(-1)[0]+S.STEP===c.anchor&&c.anchor<=now&&now<c.anchor+S.STEP);}
 function tick(s,c,now){
  if(!match(s,c))return false;
  const w=s.paper.wallets.manual,b=c.book,bookReady=P.fresh(b,c.source,c.symbol,now);let changed=false;
  if(bookReady&&b.received!==s.lastBook){s.lastBook=b.received;if(w.position){const why=P.findExit(w.position,b,now);if(why){try{stopPosition(s,c,now,why);}catch(e){s.decision='Выход не исполнен: '+e.message;}changed=true;}changed=mark(s,b,now)||changed;}}
  if(!s.enabled||!ready(c,now))return changed;
  if(!s.report||S.day(s.report.anchor)!==S.day(c.anchor)){try{s.report={...S.evaluate(c.rows,s.paper.cfg),source:c.source,symbol:c.symbol};s.decision=s.report.allowed?'Контроль пройден; ожидание нового среза':'Контроль не пройден. Ожидание нового дня.';changed=true;}catch(e){s.decision='Контроль недоступен: '+e.message;return true;}}
  if(c.anchor<=s.lastAnchor||!bookReady)return changed;
  s.lastAnchor=c.anchor;s.observed++;changed=true;
  if(w.position){s.decision='Уже есть открытая позиция';return changed;}
  if(!s.report.allowed){s.decision='Нет подтверждённого net-преимущества — вход запрещён';return changed;}
  const risk=S.risk(riskState(s,now),now);if(risk){s.decision=risk+' — вход запрещён';return changed;}
  const sig=S.signal(c.rows,s.report.chosen);if(!sig?.active){s.decision='Условия '+(S.RULES.find(r=>r.id===s.report.chosen)?.name||'стратегии')+' не выполнены';return changed;}
  if(Math.abs(b.ask/sig.reference-1)>.0015){s.decision='Цена ушла более 0,15% от сигнального закрытия';return changed;}
  if((b.ask-b.bid)/((b.ask+b.bid)/2)>.001){s.decision='Спред более 0,10%';return changed;}
  const size=Math.min(s.paper.cfg.size,w.cash*.1),c0=s.paper.cfg;
  try{const buy=P.walkBuy(b,size,c0.feePct),sell=P.walkSell(b,buy.qty,c0.feePct),cost=(buy.total-sell.total)/buy.total,assumed=1-((1-c0.slipPct/100)*(1-c0.feePct/100))/((1+c0.slipPct/100)*(1+c0.feePct/100));if(cost>assumed){s.decision='Текущая стоимость входа/выхода превышает модельную';return changed;}const p=P.open(s.paper,'manual',b,size,now,'auto:'+sig.rule,sig.anchor+sig.bars*S.STEP,sig.anchor);p.rule=sig.rule;p.reportAnchor=s.report.anchor;s.paper.log.at(-1).rule=sig.rule;s.paper.log.at(-1).reportAnchor=s.report.anchor;s.decision='Виртуальный вход · '+S.RULES.find(r=>r.id===sig.rule).name;mark(s,b,now);}
  catch(e){s.decision='Вход отменён: '+e.message;}
  return changed;
 }
 return Object.freeze({create,valid,start,stop,match,ready,tick,riskState,mark,stopPosition});
})();
