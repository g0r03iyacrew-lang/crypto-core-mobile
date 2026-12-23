import {db,EndpointError} from 'sdk';
import {eq,and} from 'sdk/db';
import {portfolios} from '../schema.js';
import {effectiveOwner} from './owner_link.js';
import {validate} from './state.js';
export async function owner(ctx){const id=ctx?.initData?.user?.id,registered=await effectiveOwner();if(!registered)throw new EndpointError('Владелец ещё не привязан. Введите одноразовый код в лаборатории.');if(id!==registered)throw new EndpointError('Доступ только владельцу CRYPTO CORE.');return id;}
export async function get(id){const row=await db.select().from(portfolios).where(eq(portfolios.userId,id)).get();return row?{...row,state:validate(JSON.parse(row.payload))}:null;}
export async function create(id,s){validate(s);const result=await db.insert(portfolios).values({userId:id,revision:0,payload:JSON.stringify(s),updatedAt:Date.now()}).onConflictDoNothing({target:portfolios.userId}).returning().run();if(!result.length)throw new EndpointError('Счёт уже создан. Существующие данные не заменены.');return s;}
export async function save(row,s){validate(s);const result=await db.update(portfolios).set({revision:row.revision+1,payload:JSON.stringify(s),updatedAt:Date.now()}).where(and(eq(portfolios.userId,row.userId),eq(portfolios.revision,row.revision))).returning().run();return result.length===1;}
