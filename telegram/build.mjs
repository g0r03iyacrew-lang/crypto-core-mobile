import {readFile,writeFile,mkdir,copyFile,rm,readdir} from 'node:fs/promises';
const expected=['lab.html','lab.css','lab-ui.js'];
const html=await readFile('lab.html','utf8');
if(!html.includes('CRYPTO CORE 5.5.0')||!html.includes('id="tradeHistory"'))throw Error('Missing 5.5.0 journal');
await rm('dist',{recursive:true,force:true});await mkdir('dist');
for(const file of expected)await copyFile(file,'dist/'+(file==='lab.html'?'index.html':file));
const raw=process.env.CRYPTO_TG_OWNER_ID||'0';
if(!/^\d{1,15}$/.test(raw)||!Number.isSafeInteger(Number(raw)))throw Error('Invalid owner ID');
await writeFile('tgcloud/lib/owner_generated.js','export const OWNER_ID = '+Number(raw)+';\n');
for(const entry of await readdir('tgcloud',{recursive:true,withFileTypes:true})){
 if(entry.isFile()&&entry.name.endsWith('.js')&&!/^[A-Za-z0-9_-]+\.js$/.test(entry.name))throw Error('Invalid module name');
}
console.log('5.5.0 paper lab built. Only the lab, journal and rules ship to the client.');
