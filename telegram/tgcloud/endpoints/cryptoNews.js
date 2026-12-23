import {kv} from 'sdk';
import {owner} from '../lib/db-state.js';
import {readNews} from '../lib/news_fetch.js';
export default async function(input,ctx){await owner(ctx);return await readNews(kv);}
