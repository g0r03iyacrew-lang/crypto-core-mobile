import {table,integer,text} from 'sdk/db';
// One owner, one PAPER portfolio. A revision guards concurrent updates.
export const portfolios=table('crypto_core_paper_v42',{
 userId:integer('user_id').primaryKey(), revision:integer('revision').notNull(),
 payload:text('payload').notNull(), updatedAt:integer('updated_at').notNull()
});
