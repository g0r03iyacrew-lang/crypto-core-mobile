'use strict';
importScripts('engine-v36.js');
self.onmessage=e=>{const {token,rows}=e.data;try{const result=Engine36.analyze(rows,horizon=>self.postMessage({token,horizon}));self.postMessage({token,result});}catch(err){self.postMessage({token,error:err.message||'Ошибка расчёта'});}};
