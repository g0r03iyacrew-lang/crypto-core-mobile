/* Explicit local migration of documented CRYPTO CORE state only. No credentials. */
'use strict';
(()=>{
 const KEYS=['cc36-prefs','cc36-journal','crypto-core-favorites-v35','cc38-lab','cc39-pilot','cc40-portfolio'];
 const MAX=3*1024*1024,$=id=>document.getElementById(id);
 function report(s){$('migrationNotice').textContent=s;}
 function validate(key,value){
   if(key==='cc38-lab'){Paper38.validState(value);if(value.run)value.run.enabled=false;}
   if(key==='cc39-pilot'){Auto39.valid(value);value.enabled=false;}
   if(key==='cc40-portfolio'){
     // Legacy reports remain in the downloaded backup. Recompute using current history after restore.
     for(const p of Strategy40.PROFILES){if(value.lanes?.[p.id])value.lanes[p.id].report=null;if(value.training?.lanes?.[p.id])value.training.lanes[p.id].report=null;}
     Portfolio40.validate(value);value.enabled=false;
     if(value.training){Research41.validate(value.training,value.market);value.training.enabled=false;}
   }
   if(key==='cc36-prefs'&&(!value||typeof value!=='object'||Array.isArray(value)))throw Error('Повреждены настройки');
   if(['cc36-journal','crypto-core-favorites-v35'].includes(key)&&!Array.isArray(value))throw Error('Повреждён журнал или избранное');
   return value;
 }
 function snapshot(){const data={};for(const k of KEYS){const v=localStorage.getItem(k);if(v!==null)data[k]=JSON.parse(v);}return{format:'crypto-core-mobile-backup',version:1,exportedAt:Date.now(),data};}
 function download(data,name){const u=URL.createObjectURL(new Blob([JSON.stringify(data,null,2)],{type:'application/json'})),a=document.createElement('a');a.href=u;a.download=name;document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(u),3000);}
 $('migrationExport').onclick=()=>{try{download(snapshot(),'CRYPTO-CORE-backup-'+new Date().toISOString().slice(0,10)+'.json');report('Резервная копия сформирована. Сохраните файл в «На iPhone».');}catch(e){report('Не удалось создать копию: '+e.message);}};
 $('migrationFile').onchange=async e=>{const f=e.target.files?.[0];if(!f)return;try{if(f.size>MAX)throw Error('Файл больше 3 МБ');const b=JSON.parse(await f.text());if(b.format!=='crypto-core-mobile-backup'||b.version!==1||!b.data||typeof b.data!=='object'||Array.isArray(b.data))throw Error('Выберите полный backup CRYPTO CORE');const keys=Object.keys(b.data);if(!keys.length||keys.some(k=>!KEYS.includes(k)))throw Error('Неизвестный формат или поля');const next={};for(const k of keys)next[k]=JSON.stringify(validate(k,b.data[k]));if(!confirm('Восстановить '+keys.length+' разделов на этом устройстве? Их текущие данные будут заменены. Автопилоты будут на паузе. Сначала сохраните текущую копию.'))return;
 const old=Object.fromEntries(keys.map(k=>[k,localStorage.getItem(k)]));try{for(const k of keys)localStorage.setItem(k,next[k]);}catch(err){for(const k of keys){try{if(old[k]===null)localStorage.removeItem(k);else localStorage.setItem(k,old[k]);}catch{}}throw err;}location.reload();
 }catch(err){report('Импорт не выполнен: '+err.message);}finally{e.target.value='';}};
})();
