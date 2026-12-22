import {api} from 'sdk';
// Read-only preflight. It never writes to the database or sends messages.
export default async function(input){const expected=typeof input?.username==='string'?input.username.toLowerCase():'';if(!/^[a-z0-9_]{5,32}$/.test(expected)||expected.includes('gosha')||expected.includes('palletych'))throw Error('Use a separate CRYPTO CORE bot');const me=await api.getMe();if(me?.username?.toLowerCase()!==expected)throw Error('The configured bot username does not match the token');return {verified:true,username:me.username};}
