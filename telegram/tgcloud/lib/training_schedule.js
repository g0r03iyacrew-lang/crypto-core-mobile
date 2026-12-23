import {Strategy40 as S} from './strategy.js';
export const WARM_BUDGET=Object.freeze({scalp:6,day:3,swing:2,position:2});
export const LIVE_COUNT=1500;
export const anchorAt=(p,clock)=>Math.floor((clock-5000)/p.step)*p.step;
export function enabledAccounts(s){return [s.portfolio,s.portfolio.training].filter(x=>x.enabled);}
export function needsReport(s,p,anchor){return enabledAccounts(s).some(a=>{const r=a.lanes[p.id].report;return !r||r.anchor>anchor||r.period!==S.period(p,anchor);});}
export function needsObservation(s,p,anchor){return needsReport(s,p,anchor)||enabledAccounts(s).some(a=>a.lanes[p.id].lastAnchor<anchor);}
export function delayForObservation(now){return Math.max(0,Math.ceil((8000-now%60000)/1000));}
export const warmKey=m=>'cc44-progress:'+m.source+':'+m.symbol;
export function describeHistory(p,result,anchor,full,now){return {ready:result.ready,count:result.count,anchor,full,at:now,requests:result.requests,stableReady:result.stableReady,stableCount:result.stableCount};}
