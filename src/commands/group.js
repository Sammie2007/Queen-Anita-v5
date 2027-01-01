import { isAdmin, matches, participantIds, normalizeJid } from '../identity.js';
const features = Object.freeze({
  welcome:'welcome', goodbye:'goodbye', antilink:'antiLink', antiinvite:'antiInvite',
  antispam:'antiSpam', antitag:'antiTag', antimedia:'antiMedia', antiswear:'antiSwear',
  autoreact:'autoReact', autosticker:'autoSticker'
});
const help = ctx => 'Usage: '+ctx.config.prefix+'toggle <'+Object.keys(features).join('|')+'> on|off';
const mustBotAdmin = async ctx => { if(ctx.botAdmin)return true; await ctx.reply('The linked bot account must be a group admin first.');return false; };
async function targetFor(ctx) {
  const p = ctx.target();
  if(!p){await ctx.reply('Reply to a group member’s message or mention exactly one member.');return null;}
  if(matches(participantIds(p),ctx.ownIds)){await ctx.reply('This action cannot target the bot account.');return null;}
  return p;
}
export function registerGroup(add) {
  const a=(name,description,handler,opts={})=>add({name,description,category:'Group',handler,role:'admin',...opts});
  a('group','Enable or pause the bot here',async ctx=>{
    if(!['on','off','status'].includes(ctx.args))return ctx.reply('Use '+ctx.config.prefix+'group on|off|status');
    const prefs=ctx.store.group(ctx.chat);
    if(ctx.args==='status')return ctx.reply('Group bot: '+(prefs.commandsPaused?'paused':prefs.enabled?'enabled':'owner/allowed commands only')+'\nGroup automation: '+(prefs.enabled&&!prefs.commandsPaused?'enabled':'off'));
    await ctx.store.setGroup(ctx.chat,{enabled:ctx.args==='on',commandsPaused:ctx.args==='off'});
    return ctx.reply(ctx.args==='on'?'Group bot enabled. Moderation features are individually opt-in.':'Group bot paused; commands and automation stop until a group admin enables it.');
  },{aliases:['setgc']});
  a('join','Join one group by invitation in your self-chat',async ctx=>{
    if(ctx.group||!matches([normalizeJid(ctx.chat)],ctx.ownIds))return ctx.reply('Use this owner-only command in your own self-chat.');
    const invite=/^https:\/\/chat\.whatsapp\.com\/([A-Za-z0-9]{22})$/.exec(ctx.args);
    if(!invite)return ctx.reply('Provide one valid WhatsApp group invite link that you are authorized to use.');
    const joined=await ctx.sock.groupAcceptInvite(invite[1]);
    return ctx.reply(joined?'Group invitation accepted.':'WhatsApp did not confirm joining; check the invitation in WhatsApp.');
  },{role:'owner',category:'Owner'});
  a('leave','Leave this group after explicit confirmation',async ctx=>{
    if(!ctx.group||ctx.args!=='yes')return ctx.reply('To leave the current group, send '+ctx.config.prefix+'leave yes in that group.');
    await ctx.reply('Confirmed. Leaving this group now.');
    await ctx.sock.groupLeave(ctx.chat);
  },{role:'owner',category:'Owner',aliases:['left']});
  for(const [name,enabled,description] of [['add',true,'Allow one group member to use commands'],['unallow',false,'Revoke one member’s command access']]){
    a(name,description,async ctx=>{
      if(!ctx.group)return ctx.reply('Use '+ctx.config.prefix+name+' in the group where you want to change access.');
      const member=ctx.target();
      if(!member||ctx.mentions.length>1||ctx.quotedSender&&!matches([ctx.quotedSender],participantIds(member)))return ctx.reply('Tag exactly one current group member or reply to their message.');
      const ids=participantIds(member);
      if(matches(ids,ctx.ownIds)||ctx.config.ownerNumber&&ids.includes(ctx.config.ownerNumber+'@s.whatsapp.net'))return ctx.reply('The owner already has access.');
      const result=await ctx.store.setGroupAccess(ctx.chat,ids,enabled);
      if(result==='limit')return ctx.reply('This group has reached its 50-member access limit.');
      if(result==='absent')return ctx.reply('That member does not have an individual access grant.');
      if(result==='invalid')return ctx.reply('Could not verify the selected member.');
      return ctx.reply(enabled?'✅ Member allowed in this group. Normal commands are available; admin and owner permissions are unchanged.':'Member access removed. Public-mode and existing admin permissions are unchanged.');
    },{role:'owner',category:'Owner',aliases:enabled?['allow']:['revokeaccess']});
  }
  a('allowed','Check access for a member or count allowed members',ctx=>{
    if(!ctx.group)return ctx.reply('Use '+ctx.config.prefix+'allowed in a group.');
    if(ctx.mentions.length>1)return ctx.reply('Tag only one member.');
    if(ctx.mentions.length||ctx.quotedSender){
      const member=ctx.target();
      if(!member||ctx.quotedSender&&!matches([ctx.quotedSender],participantIds(member)))return ctx.reply('Tag or reply to one current member.');
      return ctx.reply(ctx.store.hasGroupAccess(ctx.chat,participantIds(member))?'This member has an individual access grant.':'This member has no individual access grant.');
    }
    const count=ctx.meta.participants.filter(p=>ctx.store.hasGroupAccess(ctx.chat,participantIds(p))).length;
    return ctx.reply('Allowed current members in this group: '+count+'. Tag or reply to a member with '+ctx.config.prefix+'allowed to check their access.');
  },{role:'owner',category:'Owner'});
  a('toggle','Configure moderation and automation',async ctx=>{
    const [feature,value,...extra]=ctx.args.toLowerCase().split(/\s+/);
    if(extra.length||!Object.hasOwn(features,feature)||!['on','off'].includes(value))return ctx.reply(help(ctx));
    await ctx.store.setGroup(ctx.chat,{[features[feature]]:value==='on'});
    return ctx.reply(feature+' '+(value==='on'?'enabled':'disabled')+' for this group.');
  });
  a('moderation','Show configured group controls',ctx=>{
    const s=ctx.store.group(ctx.chat);
    return ctx.reply(['Group bot: '+(s.enabled?'ON':'OFF'),...Object.entries(features).map(([label,key])=>label+': '+(s[key]?'ON':'OFF'))].join('\n'));
  },{aliases:['gcsetting']});
  a('setrules','Save group rules',async ctx=>{
    if(!ctx.args||ctx.args.length>1500)return ctx.reply('Enter rules of 1–1500 characters.');
    await ctx.store.setGroup(ctx.chat,{rules:ctx.args});return ctx.reply('Group rules saved.');
  });
  a('rules','Show this group’s rules',ctx=>ctx.reply(ctx.store.group(ctx.chat).rules||'No group rules configured.'),{role:'group'});
  a('badwords','Set banned words: word | word, or clear',async ctx=>{
    if(ctx.args.toLowerCase()==='clear'){await ctx.store.setGroup(ctx.chat,{bannedWords:[]});return ctx.reply('Word filter cleared.');}
    const words=[...new Set(ctx.args.toLowerCase().split('|').map(x=>x.trim()).filter(Boolean))];
    if(!words.length||words.length>30||words.some(w=>w.length<2||w.length>30))return ctx.reply('Provide up to 30 words separated by | (2–30 characters each).');
    await ctx.store.setGroup(ctx.chat,{bannedWords:words});return ctx.reply('Saved '+words.length+' filtered words. Use toggle antiswear on to activate.');
  });
  a('groupinfo','Show current group information',ctx=>ctx.reply('Group: '+(ctx.meta?.subject||'Unknown')+'\nMembers: '+(ctx.meta?.participants?.length||0)+'\nAdmins: '+(ctx.meta?.participants?.filter(isAdmin).length||0)),{role:'group',aliases:['ginfo']});
  a('listrequest','Count pending join requests for admin review',async ctx=>{
    if(!await mustBotAdmin(ctx))return;
    const requests=await ctx.sock.groupRequestParticipantsList(ctx.chat);
    if(!Array.isArray(requests))return ctx.reply('WhatsApp did not return the pending requests.');
    return ctx.reply('Pending group join requests: '+requests.length+'. Review and approve or reject people individually in WhatsApp.');
  },{aliases:['requestjoin']});
  for(const [name,action] of [['kick','remove'],['promote','promote'],['demote','demote']]){
    a(name,name==='kick'?'Remove one mentioned member':name+' one mentioned member',async ctx=>{
      if(!await mustBotAdmin(ctx))return;
      const p=await targetFor(ctx);if(!p)return;
      if(action==='remove'&&isAdmin(p))return ctx.reply('Demote the member first before removing them.');
      if(action==='demote'&&p.admin==='superadmin')return ctx.reply('The group creator cannot be demoted.');
      if(action==='promote'&&isAdmin(p))return ctx.reply('The member is already an admin.');
      if(action==='demote'&&!isAdmin(p))return ctx.reply('The member is not an admin.');
      const result=await ctx.sock.groupParticipantsUpdate(ctx.chat,[p.id||p.lid||p.phoneNumber],action);
      if(Array.isArray(result)&&result.some(x=>String(x.status)!=='200'))return ctx.reply('WhatsApp refused the group action. No further action taken.');
      return ctx.reply('Group action completed: '+name+'.');
    },{aliases:name==='kick'?['remove','kickmeta']:[]});
  }
  for(const [name,setting,description,confirmation,aliases] of [
    ['open','not_announcement','Allow members to send messages','Group opened.',['unmute']],
    ['close','announcement','Only admins may send messages','Group closed to non-admin messages.',['mute']],
    ['lock','locked','Only admins may change group settings','Group settings locked to admins.',[]],
    ['unlock','unlocked','Allow group members to change settings','Group settings unlocked.',[]]
  ]){
    a(name,description,async ctx=>{
      if(!await mustBotAdmin(ctx))return;
      await ctx.sock.groupSettingUpdate(ctx.chat,setting);return ctx.reply(confirmation);
    },{aliases});
  }
  a('setname','Change group name',async ctx=>{
    if(!await mustBotAdmin(ctx))return;if(!ctx.args||ctx.args.length>80)return ctx.reply('Enter a name up to 80 characters.');
    await ctx.sock.groupUpdateSubject(ctx.chat,ctx.args);return ctx.reply('Group name updated.');
  },{aliases:['setgname','gname','subject']});
  a('setdesc','Change group description',async ctx=>{
    if(!await mustBotAdmin(ctx))return;if(ctx.args.length>500)return ctx.reply('Description is limited to 500 characters.');
    await ctx.sock.groupUpdateDescription(ctx.chat,ctx.args);return ctx.reply('Group description updated.');
  },{aliases:['setgdesc','gdesc','desc']});
  a('invite','Get current group invite link',async ctx=>{
    if(!await mustBotAdmin(ctx))return;
    const code=await ctx.sock.groupInviteCode(ctx.chat);return ctx.reply('Share only with people invited by group admins: https://chat.whatsapp.com/'+code);
  },{aliases:['link']});
  a('revokeinvite','Reset the group invite link',async ctx=>{
    if(!await mustBotAdmin(ctx))return;await ctx.sock.groupRevokeInvite(ctx.chat);return ctx.reply('Previous invite link revoked.');
  },{aliases:['revoke']});
  a('warn','Warn one mentioned member',async ctx=>{
    const p=await targetFor(ctx);if(!p)return;
    if(isAdmin(p))return ctx.reply('Warnings are for non-admin members.');
    const id=participantIds(p).find(x=>x.endsWith('@lid'))||participantIds(p)[0];const key=ctx.store.key('warn',ctx.chat,id);
    const n=await ctx.store.update(s=>s.warnings[key]=Math.min(999,(s.warnings[key]||0)+1));
    return ctx.reply('Warning recorded ('+n+'). No member is automatically removed.');
  });
  a('warnings','Check warnings for one mentioned member',async ctx=>{
    const p=await targetFor(ctx);if(!p)return;const ids=participantIds(p);const id=ids.find(x=>x.endsWith('@lid'))||ids[0];
    return ctx.reply('Warnings: '+ctx.store.read(s=>s.warnings[ctx.store.key('warn',ctx.chat,id)]||0));
  });
  a('resetwarn','Clear one member’s warnings',async ctx=>{
    const p=await targetFor(ctx);if(!p)return;await ctx.store.update(s=>{for(const id of participantIds(p))delete s.warnings[ctx.store.key('warn',ctx.chat,id)];});return ctx.reply('Warnings cleared.');
  },{aliases:['clearwarn']});
  a('delete','Delete the quoted group message',async ctx=>{
    if(!await mustBotAdmin(ctx))return;const key=ctx.quotedKey;
    if(!key?.id||!key.participant||!ctx.targetFromQuote())return ctx.reply('Reply directly to a message by a current group member.');
    await ctx.sock.sendMessage(ctx.chat,{delete:key});return ctx.reply('Moderation deletion requested.');
  },{aliases:['del','dlt']});
}
