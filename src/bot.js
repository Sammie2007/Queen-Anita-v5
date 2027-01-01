import { readConfig } from './config.js';
import { memoryStore, accountPrefs, effectiveConfig } from './store.js';
import { createRegistry } from './commands/index.js';
import { allowed } from './commands/core.js';
import { identify, isGroup, isUser, identities, findParticipant, isAdmin, participantIds, matches } from './identity.js';
import { parseMessage, normalContent } from './transport/message.js';
import { boundedTask, boundedCache, WindowCounter } from './services/limits.js';
import { violation } from './services/moderation.js';
import { collect, ffmpegConvert } from './services/media.js';
export function createBot({config=readConfig({}),store=memoryStore(),now=Date.now,random=Math.random,fetcher=fetch,onError=()=>{}}={}) {
  const {registry,canonical}=createRegistry();
  const started=now();
  const games={quiz:new Map(),ttt:new Map(),hangman:new Map()};
  const messageIds=boundedCache(3000,10*60*1000), groupCache=boundedCache(200,30000), warned=boundedCache(2000,30000);
  const awayNotified=boundedCache(1500,60000);
  const viewedStatuses=boundedCache(2000,24*60*60*1000), statusLimit=new WindowCounter({windowMs:60000,maxKeys:1});
  const statusReactLimit=new WindowCounter({windowMs:3600000,maxKeys:1}),reactedSenders=boundedCache(500,6*3600000);
  const commandsLimit=new WindowCounter({windowMs:10000}), spam=new WindowCounter({windowMs:10000}), totalLimit=new WindowCounter({windowMs:10000});
  const withMedia=boundedTask(2),withAI=boundedTask(2);
  const queues=new Map();
  let active=0;
  const mode=()=>store.read(s=>s.mode)||config.mode;
  const ownIdsOf=sock=>identities(sock.user?.id,sock.user?.lid,sock.user?.phoneNumber);
  async function viewStatus(sock,m){
    // Only live ordinary statuses delivered to the linked account; no content download or archive.
    const prefs=accountPrefs(store,config);
    if(!prefs.autoViewStatus&&!prefs.autoStatusReact)return;
    const key=m.key, t=Number(m.messageTimestamp?.toString?.()), timestamp=t*1000;
    if(key.fromMe!==false||!isUser(key.participant)||matches(identities(key.participant,key.participantAlt),ownIdsOf(sock)))return;
    if(typeof key.id!=='string'||!key.id||key.id.length>160||!Number.isFinite(t)||timestamp<started-120000||timestamp>now()+120000||timestamp<now()-24*60*60*1000)return;
    const content=normalContent(m.message);
    if(!content||m.message.ephemeralMessage)return;
    const statusMedia=content.imageMessage||content.videoMessage||content.audioMessage;
    if(statusMedia?.viewOnce||!statusMedia&&typeof content.conversation!=='string'&&typeof content.extendedTextMessage?.text!=='string')return;
    const dedup=key.participant+':'+key.id;
    if(viewedStatuses.get(dedup,now()))return;
    if(statusLimit.hit('status',now())>60)return;
    viewedStatuses.set(dedup,true,now());
    const statusKey={remoteJid:'status@broadcast',participant:key.participant,id:key.id,fromMe:false};
    if(prefs.autoViewStatus)try{await sock.readMessages([statusKey]);}catch{onError('status-view');}
    const senderKey=store.key('status-react',key.participant);
    if(prefs.autoStatusReact&&!reactedSenders.get(senderKey,now())&&statusReactLimit.hit('status-react',now())<=10){
      reactedSenders.set(senderKey,true,now());
      try{await sock.sendMessage('status@broadcast',{react:{text:'❤️',key:statusKey}},{statusJidList:[key.participant]});}catch{onError('status-react');}
    }
  }
  async function groupMeta(sock,chat,force=false){
    if(!force){const cached=groupCache.get(chat,now());if(cached)return cached;}
    try {const meta=await sock.groupMetadata(chat);if(!Array.isArray(meta?.participants))return null;groupCache.set(chat,meta,now());return meta;}
    catch {return null;}
  }
  async function handle(sock,m){
    const current=effectiveConfig(store,config);
    const key=m?.key||{},chat=key.remoteJid;
    if(chat==='status@broadcast'){await viewStatus(sock,m);return;}
    if(!key.id||(!isGroup(chat)&&!isUser(chat))||!m.message)return;
    if(messageIds.get(chat+':'+key.id,now()))return;
    messageIds.set(chat+':'+key.id,true,now());
    const t=typeof m.messageTimestamp==='number'?m.messageTimestamp:Number(m.messageTimestamp?.toString?.());
    if(Number.isFinite(t)&&(t*1000<started-120000||t*1000>now()+120000))return;
    const ownIds=ownIdsOf(sock);
    const msg=parseMessage(m,ownIds);
    if(!msg)return;
    let who=identify(key,ownIds,config);
    if(!who.id)return;
    const group=isGroup(chat),prefs=group?store.group(chat):null;
    // Keep ordinary hashtags in conversations and groups out of the command parser.
    const selfChat=who.owner&&!group&&matches(identities(chat,key.remoteJidAlt),ownIds);
    const hashShortcut=selfChat&&current.prefix==='.';
    const hashName=hashShortcut&&/^#([a-z0-9]+)(?:\s|$)/i.exec(msg.text)?.[1]?.toLowerCase();
    const prefix=hashName&&registry.has(hashName)?'#':current.prefix;
    const body=msg.text.startsWith(prefix)?msg.text.slice(prefix.length).trim():'';
    const cmdMatch=/^([^\s]+)(?:\s+([\s\S]*))?$/u.exec(body);
    const cmd=cmdMatch?.[1]?.toLowerCase()||'',args=cmdMatch?.[2]?.trim()||'';
    const publicMode=mode()==='public';
    if(!group&&(!cmd||!publicMode&&!who.owner&&cmd!=='pair'))return;
    if(group&&!cmd&&(!publicMode||!prefs.enabled||prefs.commandsPaused))return;
    if(msg.text.length>4000&&cmd)return;
    if(key.fromMe&&!cmd)return;
    if(totalLimit.hit('all',now())>100)return;
    const entry=registry.get(cmd);
    const meta=group?await groupMeta(sock,chat,entry?.role==='admin'||['poll','add','allow','unallow','revokeaccess','allowed'].includes(cmd)):null;
    if(group&&!meta)return; // Never assume group permissions or membership.
    const senderPart=findParticipant(meta?.participants,who.ids);
    if(group&&!senderPart)return;
    if(senderPart){
      const ids=identities(...who.ids,...participantIds(senderPart));
      who={...who,ids,id:ids.find(x=>x.endsWith('@lid'))||ids[0],owner:who.owner||matches(ids,[...(config.ownerNumber?[config.ownerNumber+'@s.whatsapp.net']:[])])};
    }
    const botPart=findParticipant(meta?.participants,ownIds);
    const admin=isAdmin(senderPart),botAdmin=isAdmin(botPart);
    const granted=group&&store.hasGroupAccess(chat,who.ids);
    // Explicit group pauses take priority over individual grants. Real group admins
    // may always use the group switch, but cannot grant owner-only permissions.
    const groupControl=group&&entry?.name==='group'&&(admin||who.owner||granted||publicMode);
    if(group&&cmd&&!groupControl&&(prefs.commandsPaused||!(who.owner||granted||publicMode&&prefs.enabled)))return;
    const startsCommand=value=>value?.startsWith(current.prefix)||(hashShortcut&&value?.startsWith('#'));
    const send=async content=>{
      if(startsCommand(content.text))content={...content,text:'↳ '+content.text};
      if(startsCommand(content.caption))content={...content,caption:'↳ '+content.caption};
      const sent=await sock.sendMessage(chat,content);
      if(sent?.key?.id)messageIds.set(chat+':'+sent.key.id,true,now());
      return sent;
    };
    const reply=text=>send({text:String(text).slice(0,7000)});
    const ctx={config:current,store,canonical,chat,group,groupEnabled:group&&prefs.enabled&&!prefs.commandsPaused,meta,sock,owner:who.owner,granted,ownIds,admin,botAdmin,sender:who.id,now:now(),random,fetcher,games,withMedia,withAI,send,reply,...msg,args,cmd,selfChat,
      targetFromQuote:()=>msg.quotedSender?findParticipant(meta?.participants,[msg.quotedSender]):null,
      target:()=>msg.mentions.length===1?findParticipant(meta?.participants,msg.mentions):msg.mentions.length===0&&msg.quotedSender?findParticipant(meta?.participants,[msg.quotedSender]):null,
      async readMedia(media){
        const size=Number(media.message.fileLength?.toString?.()||0);
        if(size>config.maxMedia)throw Error('Media exceeds configured size limit.');
        return collect(await sock.downloadContentFromMessage(media.message,media.kind),config.maxMedia);
      }};
    if(current.autoRead&&!key.fromMe&&cmd)try{await sock.readMessages([key]);}catch{}
    if(group&&prefs.enabled&&!prefs.commandsPaused&&publicMode&&!key.fromMe&&entry?.name!=='group'){
      const count=spam.hit(chat+':'+who.id,ctx.now), why=violation(ctx,prefs,count);
      if(why){
        if(botAdmin)try{await sock.sendMessage(chat,{delete:key});}catch{}
        if(!warned.get(chat+':'+who.id,ctx.now)){
          warned.set(chat+':'+who.id,true,ctx.now);
          await reply(botAdmin?'Group rule triggered: '+why+'.':'Group rule triggered: '+why+'. Ask a group admin to review.');
        }
        return;
      }
      if(msg.mentions.length===1&&!cmd){
        const target=findParticipant(meta.participants,msg.mentions);
        if(target){
          const ids=participantIds(target),awayId=ids.find(x=>x.endsWith('@lid'))||ids[0];
          const away=store.read(s=>s.afk[store.key('afk',chat,awayId)]);
          const noticeKey=chat+':'+who.id+':'+awayId;
          if(away&&!awayNotified.get(noticeKey,ctx.now)){
            awayNotified.set(noticeKey,true,ctx.now);
            await reply('The mentioned member is away'+(away.reason?': '+away.reason:'.'));
          }
        }
      }
      if(prefs.autoSticker&&!cmd&&msg.directMedia?.kind==='image')try{
        await withMedia(async()=>{const input=await ctx.readMedia(msg.directMedia);const result=await ffmpegConvert(input,'sticker',config);await send({sticker:result});});return;
      }catch{onError('auto-sticker');return;}
    }
    if(!cmd)return;
    if(commandsLimit.hit(chat+':'+who.id,ctx.now)>5)return;
    if(!entry)return reply('Unknown command. Try '+current.prefix+'menu.');
    if(!allowed(entry,ctx))return reply(entry.enabled&&!entry.enabled(ctx)?'This feature is not configured.':entry.role==='admin'&&group&&admin&&!ctx.groupEnabled?'A group admin must enable group controls with '+current.prefix+'group on.':'You do not have permission to use this command.');
    // Acknowledge accepted commands once, including commands sent by the linked owner to themselves.
    if(((who.owner||granted)&&accountPrefs(store,config).commandReact)||(group&&prefs.enabled&&!prefs.commandsPaused&&publicMode&&!key.fromMe&&prefs.autoReact)){
      try{await send({react:{text:'✅',key}});}catch{}
    }
    if(current.autoTyping&&!key.fromMe)try{await sock.sendPresenceUpdate('composing',chat);}catch{}
    try{await entry.handler(ctx);}
    catch(err){onError('command:'+entry.name);await reply('Command could not complete. Check configuration, permissions, or try again.');}
    finally{if(current.autoTyping&&!key.fromMe)try{await sock.sendPresenceUpdate('paused',chat);}catch{}}
    // Drop expired in-memory games; no chat history is retained.
    for(const map of Object.values(games))for(const [k,g] of map)if(g.expires<ctx.now)map.delete(k);
  }
  async function enqueue(sock,m){
    if(active>=200)return;
    const chat=m?.key?.remoteJid;if(!chat)return;
    active++;
    const prev=queues.get(chat)||Promise.resolve();
    const task=prev.catch(()=>{}).then(()=>handle(sock,m)).catch(()=>onError('message')).finally(()=>{active--;if(queues.get(chat)===task)queues.delete(chat);});
    queues.set(chat,task);return task;
  }
  async function participants(sock,event){
    const chat=event?.id;if(!isGroup(chat))return;
    groupCache.delete(chat);
    const add=event.action==='add',remove=event.action==='remove';
    if(remove){
      for(const member of event.participants||[]){
        const ids=typeof member==='string'?identities(member):participantIds(member||{});
        if(store.hasGroupAccess(chat,ids))await store.setGroupAccess(chat,ids,false);
        await store.removeClanMembership(chat,ids);
      }
    }
    const prefs=store.group(chat);if(mode()!=='public'||!prefs.enabled||prefs.commandsPaused)return;
    if((add&&prefs.welcome)||(remove&&prefs.goodbye)){
      const count=Array.isArray(event.participants)?event.participants.length:0;
      if(!count)return;
      const text=add?'Welcome '+(count===1?'to the group!':count+' new members!')+(prefs.rules?'\nRules: '+prefs.rules:''):'Goodbye to '+(count===1?'the departing member.':count+' departing members.');
      await sock.sendMessage(chat,{text});
    }
  }
  return { enqueue,participants,mode,commandCount:canonical.length,canonical,store };
}
