import { createBot } from './bot.js';
import { readConfig } from './config.js';
const config=readConfig(process.env);
const bot=createBot({config});
const sock={user:{id:'10000000000@s.whatsapp.net'},async sendMessage(jid,c){console.log(c.text||'[media/action]');return {key:{id:'reply-'+Math.random()}};}};
const input=process.argv.slice(2).join(' ')||config.prefix+'menu';
await bot.enqueue(sock,{key:{id:'demo-1',fromMe:true,remoteJid:'10000000000@s.whatsapp.net'},message:{conversation:input}});
