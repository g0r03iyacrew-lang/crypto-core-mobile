// SHA-256 of ASCII hex tokens: no platform-specific crypto globals required.
// This implementation is tested against Node's cryptographic reference.
const K=[0x428a2f98,0x71374491,0xb5c0fbcf,0xe9b5dba5,0x3956c25b,0x59f111f1,0x923f82a4,0xab1c5ed5,0xd807aa98,0x12835b01,0x243185be,0x550c7dc3,0x72be5d74,0x80deb1fe,0x9bdc06a7,0xc19bf174,0xe49b69c1,0xefbe4786,0x0fc19dc6,0x240ca1cc,0x2de92c6f,0x4a7484aa,0x5cb0a9dc,0x76f988da,0x983e5152,0xa831c66d,0xb00327c8,0xbf597fc7,0xc6e00bf3,0xd5a79147,0x06ca6351,0x14292967,0x27b70a85,0x2e1b2138,0x4d2c6dfc,0x53380d13,0x650a7354,0x766a0abb,0x81c2c92e,0x92722c85,0xa2bfe8a1,0xa81a664b,0xc24b8b70,0xc76c51a3,0xd192e819,0xd6990624,0xf40e3585,0x106aa070,0x19a4c116,0x1e376c08,0x2748774c,0x34b0bcb5,0x391c0cb3,0x4ed8aa4a,0x5b9cca4f,0x682e6ff3,0x748f82ee,0x78a5636f,0x84c87814,0x8cc70208,0x90befffa,0xa4506ceb,0xbef9a3f7,0xc67178f2];
const rr=(x,n)=>(x>>>n)|(x<<(32-n));
export function sha256Ascii(s){
 if(typeof s!=='string'||s.length>1024||Array.from(s).some(c=>c.charCodeAt(0)>127))throw Error('Invalid ASCII input');
 const size=Math.ceil((s.length+9)/64)*64,b=new Uint8Array(size);for(let i=0;i<s.length;i++)b[i]=s.charCodeAt(i);b[s.length]=128;const view=new DataView(b.buffer);view.setUint32(size-4,s.length*8,false);
 const h=new Uint32Array([0x6a09e667,0xbb67ae85,0x3c6ef372,0xa54ff53a,0x510e527f,0x9b05688c,0x1f83d9ab,0x5be0cd19]),w=new Uint32Array(64);
 for(let offset=0;offset<size;offset+=64){for(let i=0;i<16;i++)w[i]=view.getUint32(offset+i*4,false);for(let i=16;i<64;i++){const a=w[i-15],z=w[i-2];w[i]=(w[i-16]+(rr(a,7)^rr(a,18)^(a>>>3))+w[i-7]+(rr(z,17)^rr(z,19)^(z>>>10)))>>>0;}
  let [a,c,d,e,f,g,j,k]=h;for(let i=0;i<64;i++){const t1=(k+(rr(f,6)^rr(f,11)^rr(f,25))+((f&g)^(~f&j))+K[i]+w[i])>>>0,t2=((rr(a,2)^rr(a,13)^rr(a,22))+((a&c)^(a&d)^(c&d)))>>>0;k=j;j=g;g=f;f=(e+t1)>>>0;e=d;d=c;c=a;a=(t1+t2)>>>0;}const v=[a,c,d,e,f,g,j,k];for(let i=0;i<8;i++)h[i]=(h[i]+v[i])>>>0;
 }return Array.from(h,x=>x.toString(16).padStart(8,'0')).join('');
}
export const OWNER_KEY='cc-owner-binding-v1';
export const validId=x=>Number.isSafeInteger(x)&&x>0;
export const normalizeCode=x=>typeof x==='string'&&x.length<=80&&/^[a-f0-9]{32}$/i.test(x.trim())?x.trim().toLowerCase():null;
export function matchesCode(input,hash,expires,now=Date.now()){
 const code=normalizeCode(input);if(!code||typeof hash!=='string'||!/^[a-f0-9]{64}$/.test(hash)||!Number.isFinite(expires)||now>=expires)return false;
 const digest=sha256Ascii(code);let diff=0;for(let i=0;i<64;i++)diff|=digest.charCodeAt(i)^hash.charCodeAt(i);return diff===0;
}
export async function effectiveOwnerOf(store,fixed){
 const record=await store.get(OWNER_KEY);if(record===null||record===undefined)return validId(fixed)?fixed:0;if(!validId(record?.id)||validId(fixed)&&record.id!==fixed)throw Error('Invalid or conflicting persisted owner');return record.id;
}
export async function bindOwnerOf(store,{fixed,uid,code,hash,expires,now=Date.now()}){
 if(!validId(uid))return'bad_session';const existing=await effectiveOwnerOf(store,fixed);if(existing)return existing===uid?'already':'occupied';
 if(now>=expires)return'expired';if(!matchesCode(code,hash,expires,now))return'invalid';
 if(await store.add(OWNER_KEY,{id:uid,linkedAt:now}))return'linked';
 return await effectiveOwnerOf(store,fixed)===uid?'already':'occupied';
}
