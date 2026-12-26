import { boundedCache } from '../services/limits.js';
import { accountPrefs } from '../store.js';
import { isUser } from '../identity.js';
export function createRecentMessages(){
  const cache=boundedCache(500,5*60*1000);
  const key=k=>k?.remoteJid&&k?.id?k.remoteJid+':'+k.id:'';
  return {remember(m){if(m?.key?.fromMe&&m?.message&&key(m.key))cache.set(key(m.key),m.message);},get(k){return cache.get(key(k));}};
}
export function wireSocket({sock,bot,pairing,config,saveCreds,recent,onLog=()=>{}}){
  const run=(fn,label)=>Promise.resolve().then(fn).catch(()=>onLog(label));
  sock.ev.on('creds.update',()=>run(()=>saveCreds(),'Could not persist authentication state.'));
  sock.ev.on('connection.update',update=>run(async()=>{
    await pairing.update(update);
    if(update.connection==='open')onLog(config.name+' connected.');
    if(update.connection==='close'){
      const c=update.lastDisconnect?.error?.output?.statusCode;
      onLog('WhatsApp connection closed'+(c?' ('+c+')':'')+'.');
    }
    if(update.passkeyRequired)onLog('Pairing requires a passkey, which this library version cannot complete.');
  },'Connection update failed.'));
  sock.ev.on('messages.upsert',({messages,type})=>{
    for(const m of (messages||[])){
      recent.remember(m);
      if(type==='notify')void bot.enqueue(sock,m);
    }
  });
  sock.ev.on('group-participants.update',event=>run(()=>bot.participants(sock,event),'Group update failed.'));
  sock.ev.on('call',calls=>run(async()=>{
    if(!(bot.store?accountPrefs(bot.store,config).antiCall:config.antiCall))return;
    for(const c of calls||[])if(c.status==='offer'&&isUser(c.from)&&!c.isGroup&&typeof c.id==='string')await sock.rejectCall(c.id,c.from);
  },'Call rejection failed.'));
}
