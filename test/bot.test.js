import test from 'node:test';
import assert from 'node:assert/strict';
import { createBot } from '../src/bot.js';
import { readConfig,normalizePhone } from '../src/config.js';
import { memoryStore,openStore,accountPrefs } from '../src/store.js';
import { parseMessage } from '../src/transport/message.js';
import { mkdtemp,rm,stat } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
const self='2341000000001@s.whatsapp.net',ownerLid='100001@lid',admin='2341000000002@s.whatsapp.net',guest='2341000000003@s.whatsapp.net',guestLid='100003@lid',group='123456789@g.us';
function fixture(env={}, options={}){
  const config=readConfig({BOT_MODE:'public',...env}),store=memoryStore();let clock=1800000000000,n=0;
  const bot=createBot({config,store,now:()=>clock,random:()=>0,...options});
  const sent=[],actions=[];
  const participants=[{id:ownerLid,phoneNumber:self,admin:'admin'},{id:admin,admin:'admin'},{id:guestLid,phoneNumber:guest}];
  const sock={user:{id:self,lid:ownerLid},async sendMessage(chat,content){sent.push({chat,...content});return {key:{id:'bot'+(++n)}};},
    async groupMetadata(){return {subject:'Test group',participants};},
    async groupParticipantsUpdate(chat,ids,action){actions.push({chat,ids,action});return [{status:'200'}];},
    async groupSettingUpdate(chat,setting){actions.push({chat,setting});},
    async groupUpdateSubject(chat,subject){actions.push({chat,subject});},
    async groupInviteCode(){return 'examplecode';}
  };
  async function send(text,{from=guest,chat=from,fromMe=false,context,content,id}={}){
    const m={key:{id:id||'incoming'+(++n),remoteJid:chat,fromMe,...(chat.endsWith('@g.us')?{participant:from}:{})},
      message:content|| (context?{extendedTextMessage:{text,contextInfo:context}}:{conversation:text})};
    const old=sent.length;await bot.enqueue(sock,m);return sent.slice(old);
  }
  return {bot,store,sock,send,sent,actions,participants,tick:ms=>{clock+=ms;}};
}
const reply=a=>a.find(x=>x.text)?.text;
test('configuration validates phone numbers, names, prefix and media limit',()=>{
  assert.equal(normalizePhone('2348012345678'),'2348012345678');
  for(const value of ['+2348012345678','123','00123456','234 8012345678'])assert.throws(()=>normalizePhone(value));
  assert.throws(()=>readConfig({PREFIX:'abc'}));assert.throws(()=>readConfig({MAX_MEDIA_MB:'50'}));
  assert.throws(()=>readConfig({AI_ENDPOINT:'http://example.com'}));assert.throws(()=>readConfig({DOWNLOAD_HOSTS:'https://example.com'}));
});
test('command prefix ignores Termux installation PREFIX and honors BOT_PREFIX',()=>{
  const PREFIX='/data/data/com.termux/files/usr';
  assert.equal(readConfig({PREFIX}).prefix,'.');
  assert.equal(readConfig({PREFIX,BOT_PREFIX:'!'}).prefix,'!');
  assert.equal(readConfig({PREFIX:'#'}).prefix,'#');
  assert.throws(()=>readConfig({PREFIX,BOT_PREFIX:'abc'}));
});
test('owner-only default denies visitors, permits linked account',async()=>{
  const f=fixture({BOT_MODE:'private'});
  assert.deepEqual(await f.send('.ping'),[]);
  assert.match(reply(await f.send('.ping',{from:self,fromMe:true})),/Pong/);
});
test('public mode commands, aliases, unknown, safe calculator',async()=>{
  const f=fixture();
  assert.match(reply(await f.send('.PiNG')),/Pong/);
  assert.match(reply(await f.send('.help')),/Sammie-MD/);
  assert.match(reply(await f.send('.unknown')),/Unknown/);
  assert.equal(reply(await f.send('.calc 25 * 4')),'100');
  assert.match(reply(await f.send('.calc 1 / 0')),/not finite/);
});
test('public mode cannot invoke owner commands',async()=>{
  const f=fixture();
  assert.match(reply(await f.send('.mode private')),/permission/);
  assert.equal(f.bot.mode(),'public');
  assert.match(reply(await f.send('.mode private',{from:self,fromMe:true})),/private/);
  assert.equal(f.bot.mode(),'private');
});
test('outbound text cannot trigger another bot command',async()=>{
  const f=fixture();
  assert.equal(reply(await f.send('.echo .ping',{from:self,fromMe:true})),'↳ .ping');
});
test('owner commands receive one reaction on the original key; rejected or ordinary messages do not',async()=>{
  const f=fixture();
  const sent=await f.send('.ping',{from:self,chat:self,fromMe:true,id:'my-command'});
  assert.deepEqual(sent[0].react,{text:'✅',key:{remoteJid:self,id:'my-command',fromMe:true}});
  assert.match(reply(sent),/Pong/);
  assert.deepEqual(await f.send('.ping',{from:self,chat:self,fromMe:true,id:'my-command'}),[]);
  assert.equal((await f.send('.invalid',{from:self,chat:self,fromMe:true})).some(x=>x.react),false);
  assert.equal((await f.send('.ping',{from:guest})).some(x=>x.react),false);
  assert.deepEqual(await f.send('ordinary message',{from:self,chat:self,fromMe:true}),[]);
  assert.match(reply(await f.send('.autoreact off',{from:self,chat:self,fromMe:true})),/off/);
  assert.equal((await f.send('.ping',{from:self,chat:self,fromMe:true})).some(x=>x.react),false);
  f.tick(11000);
  assert.match(reply(await f.send('.autoreact on',{from:guest})),/permission/);
  assert.equal(accountPrefs(f.store,readConfig({})).commandReact,false);
});
test('auto-view is owner-only, opt-in, reads only fresh incoming status keys once',async()=>{
  const f=fixture({BOT_MODE:'private'}), receipts=[];
  f.sock.readMessages=async keys=>receipts.push(...keys);
  const status=(id,patch={},content={extendedTextMessage:{text:'News'}},timestamp=1800000000)=>({key:{remoteJid:'status@broadcast',participant:guest,id,fromMe:false,...patch},message:content,messageTimestamp:timestamp});
  await f.bot.enqueue(f.sock,status('off'));assert.equal(receipts.length,0);
  assert.deepEqual(await f.send('.autoview on',{from:guest}),[]);
  assert.equal(accountPrefs(f.store,readConfig({})).autoViewStatus,false);
  assert.match(reply(await f.send('.autoview on',{from:self,chat:self,fromMe:true})),/on/);
  await f.bot.enqueue(f.sock,status('fresh'));
  await f.bot.enqueue(f.sock,status('fresh'));
  await f.bot.enqueue(f.sock,status('own',{fromMe:true}));
  await f.bot.enqueue(f.sock,status('own-alt',{participant:self}));
  await f.bot.enqueue(f.sock,status('no-participant',{participant:undefined}));
  await f.bot.enqueue(f.sock,status('bad-contact',{participant:group}));
  await f.bot.enqueue(f.sock,status('old',{},undefined,1799900000));
  await f.bot.enqueue(f.sock,status('no-timestamp',{},undefined,0));
  await f.bot.enqueue(f.sock,status('future',{},undefined,1800001000));
  await f.bot.enqueue(f.sock,status('view-once',{}, {viewOnceMessageV2:{message:{imageMessage:{}}}}));
  await f.bot.enqueue(f.sock,status('view-once-flag',{}, {imageMessage:{viewOnce:true}}));
  await f.bot.enqueue(f.sock,status('protocol',{}, {protocolMessage:{type:0}}));
  await f.bot.enqueue(f.sock,status('video',{}, {videoMessage:{}}));
  assert.deepEqual(receipts,[
    {remoteJid:'status@broadcast',participant:guest,id:'fresh',fromMe:false},
    {remoteJid:'status@broadcast',participant:guest,id:'video',fromMe:false}
  ]);
  assert.match(reply(await f.send('.autoview off',{from:self,chat:self,fromMe:true})),/off/);
  await f.bot.enqueue(f.sock,status('disabled'));assert.equal(receipts.length,2);
});
test('deduplicates same messages and excludes broadcast/status/view-once',async()=>{
  const f=fixture();
  await f.send('.ping',{id:'dup'});
  assert.deepEqual(await f.send('.ping',{id:'dup'}),[]);
  assert.deepEqual(await f.send('.ping',{chat:'status@broadcast'}),[]);
  assert.deepEqual(await f.send('',{content:{viewOnceMessageV2:{message:{imageMessage:{caption:'.ping'}}}}}),[]);
});
test('group commands off by default, only known admins can enable',async()=>{
  const f=fixture();
  assert.deepEqual(await f.send('.ping',{chat:group,from:guest}),[]);
  assert.match(reply(await f.send('.group on',{chat:group,from:guest})),/permission/);
  assert.match(reply(await f.send('.group on',{chat:group,from:admin})),/enabled/);
  assert.match(reply(await f.send('.ping',{chat:group,from:guest})),/Pong/);
});
test('group authorization fails closed if metadata unavailable',async()=>{
  const f=fixture();f.sock.groupMetadata=async()=>{throw Error('offline');};
  assert.deepEqual(await f.send('.group on',{chat:group,from:admin}),[]);
  assert.equal(f.store.group(group).enabled,false);
});
test('private group lets owner and individually granted members use ordinary commands only in that group',async()=>{
  const f=fixture({BOT_MODE:'private'});
  const owner={chat:group,from:self,fromMe:true};
  assert.match(reply(await f.send('.ping',owner)),/Pong/);
  assert.deepEqual(await f.send('.ping',{chat:group,from:guest}),[]);
  const add=await f.send('.add',{...owner,context:{mentionedJid:[guest]}});
  assert.match(reply(add),/Member allowed/);
  const granted=await f.send('.ping',{chat:group,from:guestLid});
  assert.match(reply(granted),/Pong/);
  assert.equal(granted.find(x=>x.react)?.react?.text,'✅');
  assert.ok(f.store.hasGroupAccess(group,[guest]));
  assert.ok(f.store.hasGroupAccess(group,[guestLid]));
  assert.deepEqual(await f.send('.ping',{chat:'99@g.us',from:guest}),[]);
  assert.deepEqual(await f.send('.ping',{from:guest}),[]);
  assert.match(reply(await f.send('.mode public',{chat:group,from:guest})),/permission/);
  assert.match(reply(await f.send('.add',{chat:group,from:guest,context:{mentionedJid:[admin]}})),/permission/);
  assert.match(reply(await f.send('.kick',{chat:group,from:guest,context:{mentionedJid:[admin]}})),/permission/);
  assert.equal(f.bot.mode(),'private');assert.equal(f.actions.length,0);
  assert.equal(f.store.group(group).enabled,false);
});
test('reply-based access, owner checks, and revocation work across verified PN and LID aliases',async()=>{
  const f=fixture({BOT_MODE:'private'}),owner={chat:group,from:self,fromMe:true};
  const quote={stanzaId:'quoted',participant:guestLid,quotedMessage:{conversation:'hello'}};
  assert.match(reply(await f.send('.add 2341000000003',owner)),/Tag exactly one/);
  assert.match(reply(await f.send('.add',{...owner,context:{...quote,mentionedJid:[admin]}})),/Tag exactly one/);
  assert.match(reply(await f.send('.add',{...owner,context:quote})),/Member allowed/);
  assert.match(reply(await f.send('.allowed',{...owner,context:{mentionedJid:[guest]}})),/has an individual/);
  assert.match(reply(await f.send('.unallow',{...owner,context:{mentionedJid:[guest]}})),/access removed/);
  assert.deepEqual(await f.send('.ping',{chat:group,from:guestLid}),[]);
  assert.equal(f.store.hasGroupAccess(group,[guest]),false);
});
test('group admin can pause and resume even in private mode; grant never creates admin privileges',async()=>{
  const f=fixture({BOT_MODE:'private'}),owner={chat:group,from:self,fromMe:true};
  await f.send('.add',{...owner,context:{mentionedJid:[guest]}});
  assert.match(reply(await f.send('.group off',{chat:group,from:admin})),/paused/);
  assert.deepEqual(await f.send('.ping',owner),[]);
  assert.deepEqual(await f.send('.ping',{chat:group,from:guest}),[]);
  assert.match(reply(await f.send('.group on',{chat:group,from:admin})),/enabled/);
  assert.match(reply(await f.send('.ping',{chat:group,from:guest})),/Pong/);
  assert.match(reply(await f.send('.kick',{chat:group,from:guest,context:{mentionedJid:[admin]}})),/permission/);
  assert.equal(f.actions.length,0);
  await f.bot.participants(f.sock,{id:group,action:'remove',participants:[{id:guestLid}]});
  assert.equal(f.store.hasGroupAccess(group,[guest]),false);
  assert.deepEqual(await f.send('.ping',{chat:group,from:guest}),[]);
});
test('pair guide never accepts or repeats phone numbers, and does not grant direct-chat access',async()=>{
  const f=fixture({BOT_MODE:'private'});
  const sent=await f.send('.pair 2348012345678',{from:guest});
  assert.match(reply(sent),/own device/);
  assert.match(reply(sent),/does not link accounts/);
  assert.doesNotMatch(reply(sent),/2348012345678/);
  assert.equal(sent.some(x=>x.react),false);
  assert.deepEqual(await f.send('.ping',{from:guest}),[]);
  assert.deepEqual(await f.send('.pair',{chat:group,from:guest}),[]);
});
test('group grants survive restart with hashed aliases and old disabled group state stays paused',async()=>{
  const dir=await mkdtemp(path.join(os.tmpdir(),'sammie-grants-'));
  try{
    const store=await openStore(dir);
    await store.update(s=>{s.groups[store.key('group','98@g.us')]={enabled:false};});
    await store.setGroupAccess(group,[guestLid,guest],true);
    const restored=await openStore(dir);
    assert.equal(restored.group('98@g.us').commandsPaused,true);
    assert.equal(restored.group(group).commandsPaused,false);
    assert.equal(restored.hasGroupAccess(group,[guest]),true);
    assert.equal(restored.hasGroupAccess(group,[guestLid]),true);
    assert.equal(restored.hasGroupAccess('99@g.us',[guest]),false);
    assert.ok(!JSON.stringify(restored.read(s=>s)).includes(guest));
    await restored.setGroupAccess(group,[guest],false);
    assert.equal(restored.hasGroupAccess(group,[guestLid]),false);
  }finally{await rm(dir,{recursive:true,force:true});}
});
test('group moderation cannot be used by a non-admin',async()=>{
  const f=fixture();await f.store.setGroup(group,{enabled:true});
  assert.match(reply(await f.send('.kick',{from:guest,chat:group,context:{mentionedJid:[admin]}})),/permission/);
  assert.equal(f.actions.length,0);
});
test('admin can remove one non-admin, never bot/group admin or arbitrary number',async()=>{
  const f=fixture();await f.store.setGroup(group,{enabled:true});
  assert.match(reply(await f.send('.kick',{from:admin,chat:group,context:{mentionedJid:[guest]}})),/completed/);
  assert.deepEqual(f.actions[0],{chat:group,ids:[guestLid],action:'remove'});
  assert.match(reply(await f.send('.kick',{from:admin,chat:group,context:{mentionedJid:[self]}})),/cannot target/);
  assert.match(reply(await f.send('.kick',{from:admin,chat:group,context:{mentionedJid:['2341000000099@s.whatsapp.net']}})),/Reply/);
  assert.equal(f.actions.length,1);
});
test('destructive action requires bot group admin',async()=>{
  const f=fixture();await f.store.setGroup(group,{enabled:true});delete f.participants[0].admin;
  assert.match(reply(await f.send('.kick',{from:admin,chat:group,context:{mentionedJid:[guest]}})),/must be a group admin/);
  assert.equal(f.actions.length,0);
});
test('new group rules and warning count saved',async()=>{
  const f=fixture();await f.store.setGroup(group,{enabled:true});
  await f.send('.setrules Respect other members',{from:admin,chat:group});
  assert.equal(reply(await f.send('.rules',{chat:group,from:guest})),'Respect other members');
  assert.match(reply(await f.send('.warn',{from:admin,chat:group,context:{mentionedJid:[guest]}})),/\(1\)/);
  assert.match(reply(await f.send('.warnings',{from:admin,chat:group,context:{mentionedJid:[guest]}})),/1/);
  await f.send('.resetwarn',{from:admin,chat:group,context:{mentionedJid:[guest]}});
  assert.match(reply(await f.send('.warnings',{from:admin,chat:group,context:{mentionedJid:[guest]}})),/0/);
  assert.equal(f.actions.length,0);
});
test('opt-in link filter deletes non-admin links; admins exempt',async()=>{
  const f=fixture();await f.store.setGroup(group,{enabled:true,antiLink:true});
  const sent=await f.send('https://example.com',{chat:group,from:guest});
  assert.ok(sent.some(x=>x.delete));
  assert.match(reply(sent),/links/);
  const exempt=await f.send('https://example.com',{chat:group,from:admin});
  assert.deepEqual(exempt,[]);
});
test('word filters respect whole words and escape regex',async()=>{
  const f=fixture();await f.store.setGroup(group,{enabled:true,antiSwear:true,bannedWords:['bad','a.b']});
  assert.deepEqual(await f.send('badminton',{chat:group,from:guest}),[]);
  assert.ok((await f.send('a.b',{chat:group,from:guest})).some(x=>x.delete));
});
test('group welcomes only when enabled, private mode prevents automation',async()=>{
  const f=fixture();await f.bot.participants(f.sock,{id:group,action:'add',participants:[guest]});assert.equal(f.sent.length,0);
  await f.store.setGroup(group,{enabled:true,welcome:true});
  await f.bot.participants(f.sock,{id:group,action:'add',participants:[guest]});assert.match(f.sent[0].text,/Welcome/);
});
test('AFK only informs a group that an explicitly away member was mentioned',async()=>{
  const f=fixture();await f.store.setGroup(group,{enabled:true});
  await f.send('.afk away for lunch',{chat:group,from:guest});
  assert.match(reply(await f.send('hello',{chat:group,from:admin,context:{mentionedJid:[guestLid]}})),/away for lunch/);
  await f.send('.back',{chat:group,from:guest});f.tick(61000);
  assert.deepEqual(await f.send('hello',{chat:group,from:admin,context:{mentionedJid:[guestLid]}}),[]);
});
test('quote parsing rejects view-once and cross-chat media',()=>{
  const make=context=>({key:{remoteJid:group},message:{extendedTextMessage:{text:'.sticker',contextInfo:context}}});
  const common={stanzaId:'q1',participant:guest};
  assert.equal(parseMessage(make({...common,quotedMessage:{viewOnceMessageV2:{message:{imageMessage:{}}}}})).media,null);
  assert.equal(parseMessage(make({...common,remoteJid:'9@g.us',quotedMessage:{imageMessage:{}}})).media,null);
  assert.equal(parseMessage(make({...common,quotedMessage:{imageMessage:{}}})).media.kind,'image');
});
test('save copies only ordinary supported media into the linked owner self-chat',async()=>{
  const f=fixture({BOT_MODE:'private'});let downloads=0;
  const png=Buffer.from([137,80,78,71,13,10,26,10]);
  f.sock.downloadContentFromMessage=async()=>{downloads++;return [png];};
  const common={stanzaId:'quoted',participant:self};
  const opts={from:self,chat:self,fromMe:true};
  const saved=await f.send('.save',{...opts,context:{...common,quotedMessage:{imageMessage:{}}}});
  assert.deepEqual(saved.find(x=>x.document)?.document,png);
  assert.equal(saved.find(x=>x.document)?.mimetype,'image/png');
  assert.equal(downloads,1);
  for(const quotedMessage of [
    {viewOnceMessageV2:{message:{imageMessage:{}}}},
    {imageMessage:{viewOnce:true}},
    {ephemeralMessage:{message:{imageMessage:{}}}},
    {imageMessage:{contextInfo:{expiration:86400}}}
  ]){
    const result=await f.send('.save',{...opts,context:{...common,quotedMessage}});
    assert.match(reply(result),/cannot be saved/);
    assert.equal(result.some(x=>x.document),false);
  }
  f.tick(11000);
  assert.match(reply(await f.send('.save',{...opts,chat:guest,context:{...common,quotedMessage:{imageMessage:{}}}})),/self-chat only/);
  assert.equal(downloads,1);
});
test('quiz reward, daily rate limit, shop uses virtual coins',async()=>{
  const f=fixture();
  assert.match(reply(await f.send('.quiz')),/9 × 7/);
  assert.match(reply(await f.send('.answer 63')),/Correct/);
  assert.match(reply(await f.send('.daily')),/50/);
  f.tick(11000);
  assert.match(reply(await f.send('.daily')),/Next reward/);
  assert.match(reply(await f.send('.buy potion')),/Purchased/);
  assert.match(reply(await f.send('.inventory')),/potion/);
});
test('game and AI features are per user; unconfigured AI denied',async()=>{
  const f=fixture();
  assert.match(reply(await f.send('.ai hello')),/not configured/);
  assert.match(reply(await f.send('.ttt')),/You are X/);
  assert.match(reply(await f.send('.move 1')),/Your turn/);
  assert.match(reply(await f.send('.move 1',{from:admin})),/Start a game/);
});
test('arithmetic quiz uses selectable difficulty, existing answer flow, and XP',async()=>{
  const f=fixture();
  assert.match(reply(await f.send('.math medium')),/2 × 2/);
  assert.match(reply(await f.send('.answer 4')),/Correct/);
  assert.match(reply(await f.send('.rank')),/XP 5/);
  assert.match(reply(await f.send('.math hard')),/\(3 × 3\) − 2/);
  assert.match(reply(await f.send('.answer 7')),/Correct/);
});
test('registration only shares opted-in nickname and XP in the current group',async()=>{
  const f=fixture();await f.store.setGroup(group,{enabled:true});
  await f.send('.register SkyPlayer',{from:guest});
  assert.match(reply(await f.send('.leaderboard',{from:admin,chat:group})),/SkyPlayer/);
  assert.doesNotMatch(reply(await f.send('.leaderboard',{from:admin,chat:group})),/234100/);
  await f.send('.unregister',{from:guest});
  assert.match(reply(await f.send('.leaderboard',{from:admin,chat:group})),/No opted-in/);
  assert.match(reply(await f.send('.register 2341234567',{from:guest})),/Choose a nickname/);
});
test('virtual pet costs coins, training is rate limited, and pet is per player',async()=>{
  const f=fixture();
  await f.send('.daily');
  assert.match(reply(await f.send('.adopt fox')),/adopted/);
  assert.match(reply(await f.send('.trainpet')),/\+10 pet XP/);
  assert.match(reply(await f.send('.trainpet')),/rest/);
  assert.match(reply(await f.send('.feedpet')),/100/);
  assert.match(reply(await f.send('.pet',{from:admin})),/No pet/);
  const state=f.store.read(s=>s.players[f.store.key('player',guest)]);
  assert.equal(state.coins,20);assert.equal(state.pet.xp,10);
});
test('clans are group-local, voluntary and missions have a cooldown',async()=>{
  const f=fixture();await f.store.setGroup(group,{enabled:true});await f.store.setGroup('99@g.us',{enabled:true});
  assert.match(reply(await f.send('.clan create Sky',{chat:group,from:admin})),/Clan created/);
  assert.match(reply(await f.send('.clan join Sky',{chat:group,from:guest})),/joined/);
  assert.match(reply(await f.send('.clan join Sky',{chat:'99@g.us',from:guest})),/not found/);
  assert.match(reply(await f.send('.clan mission',{chat:group,from:guest})),/\+12 shared XP/);
  assert.match(reply(await f.send('.clan mission',{chat:group,from:guest})),/30 minutes/);
  assert.match(reply(await f.send('.clan status',{chat:group,from:admin})),/Members: 2/);
  assert.match(reply(await f.send('.clan leave',{chat:group,from:guest})),/left/);
  assert.match(reply(await f.send('.clans',{chat:group,from:admin})),/1 members/);
  await f.send('.clan join Sky',{chat:group,from:guest});
  await f.bot.participants(f.sock,{id:group,action:'remove',participants:[{id:guestLid,phoneNumber:guest}]});
  assert.match(reply(await f.send('.clans',{chat:group,from:admin})),/1 members/);
});
test('group locking, request counts and aliases preserve admin checks',async()=>{
  const f=fixture();await f.store.setGroup(group,{enabled:true});
  f.sock.groupRequestParticipantsList=async()=>[{jid:'2341000000099@s.whatsapp.net'}];
  assert.match(reply(await f.send('.lock',{chat:group,from:guest})),/permission/);
  assert.match(reply(await f.send('.lock',{chat:group,from:admin})),/locked/);
  assert.match(reply(await f.send('.unmute',{chat:group,from:admin})),/opened/);
  assert.equal(f.actions[0].setting,'locked');assert.equal(f.actions[1].setting,'not_announcement');
  const replyText=reply(await f.send('.listrequest',{chat:group,from:admin}));
  assert.match(replyText,/requests: 1/);assert.doesNotMatch(replyText,/234100/);
  delete f.participants[0].admin;
  assert.match(reply(await f.send('.unlock',{chat:group,from:admin})),/must be a group admin/);
});
test('join and leave require owner, exact target and explicit leave confirmation',async()=>{
  const f=fixture();let joined=0,left=0;
  f.sock.groupAcceptInvite=async code=>{joined++;assert.equal(code,'abcdefghijklmnopqrstuv');return group;};
  f.sock.groupLeave=async id=>{left++;assert.equal(id,group);};
  const owner={chat:self,from:self,fromMe:true};
  assert.match(reply(await f.send('.join https://chat.whatsapp.com/abcdefghijklmnopqrstuv',{from:guest})),/permission/);
  assert.match(reply(await f.send('.join https://example.com/abcdefghijklmnopqrstuv',owner)),/valid WhatsApp/);
  assert.match(reply(await f.send('.join https://chat.whatsapp.com/abcdefghijklmnopqrstuv',owner)),/accepted/);
  assert.equal(joined,1);
  assert.match(reply(await f.send('.leave',{...owner,chat:group})),/leave yes/);
  assert.equal(left,0);
  assert.match(reply(await f.send('.left yes',{...owner,chat:group})),/Leaving/);assert.equal(left,1);
});
test('commands throttled after five in a rolling interval',async()=>{
  const f=fixture();for(let i=0;i<5;i++)assert.match(reply(await f.send('.ping')),/Pong/);
  assert.deepEqual(await f.send('.ping'),[]);
  f.tick(11000);assert.match(reply(await f.send('.ping')),/Pong/);
});
test('persistent state writes atomically, hashes keys, and preserves data',async()=>{
  const dir=await mkdtemp(path.join(os.tmpdir(),'sammie-test-'));
  try{
    const store=await openStore(dir);
    await store.update(s=>{delete s.automation;});
    const previous=await openStore(dir);
    assert.deepEqual(accountPrefs(previous,readConfig({})),{autoRead:false,autoTyping:false,antiCall:false,autoStatusReact:false,autoViewStatus:false,commandReact:true});
    await store.update(s=>{s.automation={autoRead:false,autoTyping:false,antiCall:false,autoStatusReact:false,autoViewStatus:true,commandReact:false};});
    await Promise.all([store.player(guest,p=>p.coins+=10),store.player(guest,p=>p.coins+=15)]);
    await store.setGroup(group,{enabled:true});
    const restored=await openStore(dir);
    assert.equal(restored.group(group).enabled,true);
    assert.deepEqual(accountPrefs(restored,readConfig({})),{autoRead:false,autoTyping:false,antiCall:false,autoStatusReact:false,autoViewStatus:true,commandReact:false});
    assert.equal((await restored.player(guest,p=>p)).coins,25);
    assert.ok(!JSON.stringify(restored.read(s=>s)).includes(guest));assert.equal((await stat(path.join(dir,'state.json'))).mode&0o777,0o600);
    await restored.forget(guest,group);assert.equal((await restored.player(guest,p=>p)).coins,0);
  }finally{await rm(dir,{recursive:true,force:true});}
});

test('expanded local tools and hangman are functional',async()=>{
 const f=fixture();
 assert.equal(reply(await f.send('.upper Sammie')),'SAMMIE');
 assert.equal(reply(await f.send('.reverse abc')),'cba');
 assert.equal(reply(await f.send('.b64encode Sammie')),'U2FtbWll');
 assert.equal(reply(await f.send('.b64decode U2FtbWll')),'Sammie');
 assert.match(reply(await f.send('.hangman')),/_ _ _ _ _ _/);
 f.tick(11000);
 assert.match(reply(await f.send('.hangman b')),/^b _ _ _ _ _/);
 assert.match(reply(await f.send('.hangman a')),/^b a _ a _ a/);
 assert.match(reply(await f.send('.hangman n')),/You won.*banana/);
 assert.match(reply(await f.send('.joke')),/computer/);
});
test('name, command prefix, and automation are persistent owner settings',async()=>{
 const f=fixture();
 assert.match(reply(await f.send('.setprefix !')),/permission/);
 assert.equal(f.store.read(s=>s.branding),undefined);
 const owner={from:self,chat:self,fromMe:true};
 assert.match(reply(await f.send('.setbotname Sammie-X',owner)),/Sammie-X/);
 assert.match(reply(await f.send('.setprefix !',owner)),/Prefix changed/);
 assert.deepEqual(await f.send('.ping',owner),[]);
 assert.match(reply(await f.send('!menu',owner)),/Sammie-X/);
 assert.match(reply(await f.send('!autoread on',owner)),/on/);
 assert.equal(accountPrefs(f.store,readConfig({})).autoRead,true);
 assert.deepEqual(f.store.read(s=>s.branding),{name:'Sammie-X',prefix:'!'});
 assert.match(reply(await f.send('!ping')),/Pong/);
});
test('private notes can only be written and displayed in owner self-chat',async()=>{
 const f=fixture(),owner={from:self,chat:self,fromMe:true};
 assert.match(reply(await f.send('.store secret')),/permission/);
 assert.match(reply(await f.send('.store My note',{...owner,chat:guest})),/self-chat/);
 assert.match(reply(await f.send('.store My note',owner)),/saved/);
 assert.match(reply(await f.send('.storelist',owner)),/My note/);
 assert.match(reply(await f.send('.storeclear yes',owner)),/deleted/);
 assert.deepEqual(f.store.read(s=>s.notes),[]);
});
test('group announcements require enabled group, visible mentions, confirmation and cooldown',async()=>{
 const f=fixture();
 const o={from:self,chat:group,fromMe:true};
 assert.match(reply(await f.send('.tagall yes | hello',o)),/enable/);
 await f.send('.group on',o);
 assert.match(reply(await f.send('.tagall hello',o)),/yes/);
 const a=await f.send('.tagall yes | meeting',o);
 assert.equal(a.find(x=>x.mentions).mentions.length,3);
 assert.match(a.find(x=>x.mentions).text,/@/);
 assert.match(reply(await f.send('.tagadmins yes | another',o)),/10 minutes/);
 assert.equal((await f.send('.tagall yes | meeting',{from:guest,chat:group})).some(x=>x.mentions),false);
});
test('public API tools request only fixed services, validated input, no credentials',async()=>{
 const seen=[];
 const f=fixture({}, {fetcher:async(url,opts)=>{
  seen.push({url,opts});
  if(url.includes('geocoding-api'))return Response.json({results:[{name:'Lagos',country:'Nigeria',latitude:6.5,longitude:3.4}]});
  if(url.includes('open-meteo'))return Response.json({current:{temperature_2m:28,apparent_temperature:30,relative_humidity_2m:80,wind_speed_10m:10,time:'2026-12-26T12:00'}});
  if(url.includes('api.github.com'))return Response.json({full_name:'owner/project',description:'test',stargazers_count:5,forks_count:1});
  return Response.json({name:'test',version:'1.0'});
 }});
 assert.match(reply(await f.send('.weather Lagos')),/28 °C/);
 assert.match(reply(await f.send('.github owner/project')),/Stars: 5/);
 assert.match(reply(await f.send('.github owner/..')),/Use github/);
 assert.match(reply(await f.send('.npm test')),/1.0/);
 assert.match(reply(await f.send('.ytsearch jazz')),/youtube.com/);
 assert.equal(seen.length,4);
 assert.ok(seen.every(x=>x.opts.redirect==='error'&&!x.opts.headers.authorization));
});
test('model routes require explicit credentials or matching configured model and do not leak keys',async()=>{
 const requests=[];
 const opts={fetcher:async(url,opts)=>{requests.push({url,opts});return Response.json({choices:[{message:{content:'model response'}}]});}};
 const f=fixture({AI_ENDPOINT:'https://example.com/chat',AI_API_KEY:'private-default-key',AI_MODEL:'gemma-3',AI_ROUTES_JSON:JSON.stringify({qwen:{endpoint:'https://example.org/chat',model:'qwen-test',keyEnv:'QWEN_API_KEY'}}),QWEN_API_KEY:'private-qwen-key'},opts);
 assert.match(reply(await f.send('.gpt5 hi')),/not configured/);
 assert.equal(requests.length,0);
 assert.equal(reply(await f.send('.gemma hi')),'model response');
 assert.equal(reply(await f.send('.qwen hi')),'model response');
 assert.equal(JSON.parse(requests[1].opts.body).model,'qwen-test');
 assert.equal(requests[1].opts.headers.authorization,'Bearer private-qwen-key');
 const info=reply(await f.send('.providers'));
 assert.match(info,/gemma/);assert.match(info,/qwen/);assert.doesNotMatch(info,/private-/);
 assert.throws(()=>readConfig({AI_ROUTES_JSON:'{"gpt":{"endpoint":"http://unsafe.test","model":"gpt","keyEnv":"KEY"}}'}));
});
test('optional image generation sends model prompt and returns bounded inline image only',async()=>{
 const requests=[];
 const png=Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVQIHWP4z8DwHwAFgAI/ScLttAAAAABJRU5ErkJggg==','base64');
 const f=fixture({IMAGE_ROUTES_JSON:JSON.stringify({text2img:{endpoint:'https://example.org/images',model:'test-img',keyEnv:'IMAGE_KEY'}}),IMAGE_KEY:'private-image-key'},{fetcher:async(url,opts)=>{requests.push({url,opts});return Response.json({data:[{b64_json:png.toString('base64')}]});}});
 assert.match(reply(await f.send('.flux house')),/not configured/);
 const sent=await f.send('.imagine A garden');
 assert.deepEqual(sent.find(x=>x.image).image,png);
 assert.equal(JSON.parse(requests[0].opts.body).prompt,'A garden');
 assert.equal(requests[0].opts.redirect,'error');
 assert.equal(requests.length,1);
});

test('media service routes use the configured private Space; strict mode preserves existing AI',async()=>{
 const requests=[];
 const f=fixture({MEDIA_HF_TOKEN:'private-media-key',AI_ENDPOINT:'https://example.org/chat',AI_MODEL:'gemma',AI_API_KEY:'private-ai-key'},{fetcher:async(url,opt)=>{
  requests.push({url,opt});
  if(url.includes('example.org'))return Response.json({choices:[{message:{content:'Direct answer'}}]});
  if(opt.method==='POST')return Response.json({event_id:'good-job'});
  return new Response('event: complete\ndata: ["service ready"]\n\n');
 }});
 assert.match(reply(await f.send('.mediahealth')),/permission/);
 assert.equal(reply(await f.send('.mediahealth',{from:self,chat:self,fromMe:true})),'service ready');
 assert.match(reply(await f.send('.providers')),/text2img.*dreamshaper/);
 assert.equal(reply(await f.send('.strict Is two plus two five?')),'Direct answer');
 assert.match(JSON.parse(requests.at(-1).opt.body).messages[0].content,/accuracy over agreement/);
 assert.equal(requests[0].opt.headers.authorization,'Bearer private-media-key');
 assert.equal(requests.at(-1).opt.headers.authorization,'Bearer private-ai-key');
});
test('new status reactions are opt-in and target only a fresh status author, with sender cooldown',async()=>{
 const f=fixture({BOT_MODE:'private'});
 const o={from:self,chat:self,fromMe:true};
 const calls=[];f.sock.sendMessage=async(chat,content,options)=>{calls.push({chat,content,options});return {key:{id:'bot-'+calls.length}};};
 const status=(id)=>({key:{remoteJid:'status@broadcast',id,participant:guest,fromMe:false},message:{conversation:'hello'},messageTimestamp:1800000000});
 await f.bot.enqueue(f.sock,status('off'));assert.equal(calls.length,0);
 await f.send('.autostatusreact on',o);
 await f.bot.enqueue(f.sock,status('fresh'));await f.bot.enqueue(f.sock,status('second'));
 const reactions=calls.filter(x=>x.chat==='status@broadcast');
 assert.equal(reactions.length,1);assert.equal(reactions[0].content.react.key.participant,guest);
 assert.deepEqual(reactions[0].options.statusJidList,[guest]);
});
test('group and channel posting requires confirmation and verified administration',async()=>{
 const f=fixture();
 const g={from:self,chat:group,fromMe:true},o={from:self,chat:self,fromMe:true};
 const sent=[];f.sock.sendMessage=async(chat,content,opts)=>{sent.push({chat,content,opts});return {key:{id:'b'+sent.length}};};
 await f.send('.gcstatus yes | event',g);assert.equal(sent.filter(x=>x.opts?.groupStatus).length,0);
 await f.send('.setgc on',g);
 await f.send('.gcstatus event',g);assert.equal(sent.filter(x=>x.opts?.groupStatus).length,0);
 await f.send('.gcstatus yes | event',g);assert.equal(sent.filter(x=>x.opts?.groupStatus).length,1);
 const ch='123456789012345@newsletter';
 f.sock.newsletterMetadata=async()=>({id:ch,viewer_metadata:{role:'SUBSCRIBER'}});
 await f.send('.setchannel '+ch,o);assert.equal(f.store.read(s=>s.channel),undefined);
 f.sock.newsletterMetadata=async()=>({id:ch,viewer_metadata:{role:'ADMIN'}});
 await f.send('.setchannel '+ch,o);assert.equal(f.store.read(s=>s.channel),ch);
 await f.send('.postch yes | test',o);assert.equal(sent.filter(x=>x.chat===ch).length,1);
 f.sock.newsletterMetadata=async()=>({id:ch,viewer_metadata:{role:'SUBSCRIBER'}});
 await f.send('.postch yes | blocked',o);assert.equal(sent.filter(x=>x.chat===ch).length,1);
});
test('shorturl is a confirmed owner-only public link service with exact allowed host and bounded response',async()=>{
 const seen=[];const f=fixture({},{fetcher:async(url,opts)=>{seen.push({url,opts});return Response.json({shorturl:'https://is.gd/test123'});}});
 const o={from:self,chat:self,fromMe:true};
 assert.match(reply(await f.send('.shorturl yes | https://github.com/example/project')),/permission/);
 assert.match(reply(await f.send('.shorturl yes | https://github.com.evil.example/foo',o)),/trusted public/);
 assert.match(reply(await f.send('.shorturl yes | https://github.com/example/project?token=secret',o)),/trusted public/);
 assert.match(reply(await f.send('.shorturl yes | https://github.com/example/project',o)),/is.gd\/test123/);
 assert.equal(seen.length,1);
});
