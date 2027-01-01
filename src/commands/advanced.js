import { matches,normalizeJid } from '../identity.js';
import { WindowCounter } from '../services/limits.js';
const owner={role:'owner',category:'Owner'},admin={role:'admin',category:'Group'};
const self=ctx=>ctx.owner&&!ctx.group&&matches([normalizeJid(ctx.chat)],ctx.ownIds);
const confirmed=args=>/^yes\s*\|\s*(.{1,600})$/su.exec(args)?.[1];
const channelId=/^\d{10,25}@newsletter$/;
export function registerAdvanced(add){
 const a=(name,description,handler,opts={})=>add({name,description,handler,category:'Tools',...opts});
 const posting=new WindowCounter({windowMs:600000,maxKeys:300});
 a('gcstatus','Post one confirmed text status in this enabled group',async ctx=>{
  if(!ctx.botAdmin)return ctx.reply('The linked account must be a current group admin.');
  const text=confirmed(ctx.args);
  if(!text)return ctx.reply('Send '+ctx.config.prefix+'gcstatus yes | text in the current group.');
  if(posting.hit(ctx.chat,ctx.now)>1)return ctx.reply('One group status per ten minutes.');
  await ctx.sock.sendMessage(ctx.chat,{text},{groupStatus:true});return ctx.reply('Group status submitted.');
 },admin);
 a('postnews','Post an explicit text announcement in this group',async ctx=>{
  const text=confirmed(ctx.args);if(!text)return ctx.reply('Send '+ctx.config.prefix+'postnews yes | announcement.');
  if(posting.hit(ctx.chat,ctx.now)>1)return ctx.reply('One announcement per ten minutes.');
  return ctx.send({text});
 },admin);
 a('setchannel','Choose your own administered channel in self-chat',async ctx=>{
  if(!self(ctx))return ctx.reply('Use in your own self-chat only.');
  if(ctx.args==='clear'){await ctx.store.update(s=>{delete s.channel;});return ctx.reply('Channel selection cleared.');}
  if(!channelId.test(ctx.args)||typeof ctx.sock.newsletterMetadata!=='function')return ctx.reply('Enter your own channel JID ending in @newsletter.');
  const meta=await ctx.sock.newsletterMetadata('jid',ctx.args);
  if(!meta||meta.id!==ctx.args||!['ADMIN','OWNER'].includes(meta.viewer_metadata?.role))return ctx.reply('Could not verify that your linked account administers this channel.');
  await ctx.store.update(s=>{s.channel=ctx.args;});return ctx.reply('Your administered channel is selected.');
 },owner);
 a('postch','Post one confirmed message to your selected administered channel',async ctx=>{
  if(!self(ctx))return ctx.reply('Use in your own self-chat.');
  const id=ctx.store.read(s=>s.channel),text=confirmed(ctx.args);
  if(!id||!channelId.test(id)||!text)return ctx.reply('Select your channel with setchannel and use postch yes | text.');
  const meta=await ctx.sock.newsletterMetadata('jid',id);
  if(!meta||meta.id!==id||!['ADMIN','OWNER'].includes(meta.viewer_metadata?.role))return ctx.reply('Channel admin access could not be verified.');
  if(posting.hit(id,ctx.now)>1)return ctx.reply('One channel post per ten minutes.');
  await ctx.sock.sendMessage(id,{text});return ctx.reply('Channel post submitted.');
 },owner);
 a('label','Apply or remove an existing WhatsApp Business label to the current chat',async ctx=>{
  const [action,id]=ctx.args.split(/\s+/);
  if(!['add','remove'].includes(action)||!/^\d{1,12}$/.test(id||'')||ctx.args.split(/\s+/).length!==2)return ctx.reply('Use label add ID or label remove ID. Use an existing label ID; Business support required.');
  const fn=action==='add'?ctx.sock.addChatLabel:ctx.sock.removeChatLabel;
  if(typeof fn!=='function')return ctx.reply('The SDK does not support this operation.');
  await fn.call(ctx.sock,ctx.chat,id);return ctx.reply('Label change submitted.');
 },owner);
 a('statusaudience','Set a small explicit list for your own text status posts',async ctx=>{
  if(!self(ctx))return ctx.reply('Use in your own self-chat.');
  if(ctx.args==='clear'){await ctx.store.update(s=>{delete s.statusAudience;});return ctx.reply('Audience cleared. No status will be posted without a list.');}
  if(!ctx.args)return ctx.reply('Selected audience: '+(ctx.store.read(s=>s.statusAudience)?.length||0)+' people.');
  const values=[...new Set(ctx.args.split(/[ ,]+/))];
  if(!values.length||values.length>5||values.some(x=>!(/^[1-9]\d{6,14}$/.test(x))))return ctx.reply('Provide up to five explicitly selected country-code phone numbers, or clear.');
  if(typeof ctx.sock.onWhatsApp!=='function')return ctx.reply('Unable to verify WhatsApp recipients.');
  const results=await ctx.sock.onWhatsApp(...values);
  if(!Array.isArray(results)||results.length!==values.length||results.some(x=>!x.exists||!/^\d+@s\.whatsapp\.net$/.test(x.jid||'')))return ctx.reply('Could not verify all specified recipients.');
  await ctx.store.update(s=>{s.statusAudience=results.map(x=>x.jid);});return ctx.reply('Explicit audience saved: '+results.length+' people.');
 },owner);
 a('poststatus','Publish one text status to the explicitly selected audience',async ctx=>{
  if(!self(ctx))return ctx.reply('Use in your own self-chat.');
  const audience=ctx.store.read(s=>s.statusAudience),text=confirmed(ctx.args);
  if(!text||!Array.isArray(audience)||audience.length<1||audience.length>5||audience.some(x=>!/^\d+@s\.whatsapp\.net$/.test(x)))return ctx.reply('Set an explicit audience, then use poststatus yes | text. No all-contacts broadcast.');
  if(posting.hit('personal-status',ctx.now)>1)return ctx.reply('One status per ten minutes.');
  await ctx.sock.sendMessage('status@broadcast',{text},{statusJidList:audience,broadcast:true});return ctx.reply('Status submitted to the selected audience.');
 },owner);
 a('storefilter','Search your own private saved notes',ctx=>{
  if(!self(ctx)||!ctx.args)return ctx.reply('Use storefilter keyword in self-chat.');
  const term=ctx.args.toLowerCase().slice(0,100);
  return ctx.reply((ctx.store.read(s=>s.notes)||[]).filter(n=>n.toLowerCase().includes(term)).join('\n').slice(0,6500)||'No matching notes.');
 },owner);
 a('debug','Show safe diagnostic counts, not credentials',ctx=>ctx.reply('Node: '+process.version+'\nCommands: '+ctx.canonical.length+'\nAI configured: '+Boolean(ctx.config.aiKey&&ctx.config.aiEndpoint)+'\nMedia configured: '+Boolean(ctx.config.mediaSpace)+'\nCurrent chat game count: '+[...Object.values(ctx.games)].reduce((n,m)=>n+Number(m.has(ctx.chat+':'+ctx.sender)),0)),owner);
 a('antibug','Show the existing input and media protections',ctx=>ctx.reply('Command length limits, media byte limits, deduplication, bounded task execution, group permission checks and view-once exclusion are always enabled.'),owner);
 a('clearcache','Clear your own active games without touching auth or data',ctx=>{if(!self(ctx)||ctx.args!=='yes')return ctx.reply('In self-chat, use clearcache yes.');for(const map of Object.values(ctx.games))map.delete(ctx.chat+':'+ctx.sender);return ctx.reply('Your in-memory game cache cleared. Session and configuration unchanged.');},owner);
 a('set','Select an existing owner settings command',ctx=>ctx.reply('Use '+ctx.config.prefix+'setprefix, '+ctx.config.prefix+'setbotname, '+ctx.config.prefix+'settings, '+ctx.config.prefix+'autoread, or '+ctx.config.prefix+'autostatusreact.'),owner);
}
