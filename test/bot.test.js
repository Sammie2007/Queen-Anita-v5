import test from 'node:test';
import assert from 'node:assert/strict';
import { createBot } from '../src/bot.js';
import { readConfig,normalizePhone } from '../src/config.js';
import { memoryStore,openStore } from '../src/store.js';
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
    const m={key:{id:id||'incoming'+(++n),remoteJid:chat,fromMe,...(chat===group?{participant:from}:{})},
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
test('commands throttled after five in a rolling interval',async()=>{
  const f=fixture();for(let i=0;i<5;i++)assert.match(reply(await f.send('.ping')),/Pong/);
  assert.deepEqual(await f.send('.ping'),[]);
  f.tick(11000);assert.match(reply(await f.send('.ping')),/Pong/);
});
test('persistent state writes atomically, hashes keys, and preserves data',async()=>{
  const dir=await mkdtemp(path.join(os.tmpdir(),'sammie-test-'));
  try{
    const store=await openStore(dir);
    await Promise.all([store.player(guest,p=>p.coins+=10),store.player(guest,p=>p.coins+=15)]);
    await store.setGroup(group,{enabled:true});
    const restored=await openStore(dir);
    assert.equal(restored.group(group).enabled,true);
    assert.equal((await restored.player(guest,p=>p)).coins,25);
    assert.ok(!JSON.stringify(restored.read(s=>s)).includes(guest));assert.equal((await stat(path.join(dir,'state.json'))).mode&0o777,0o600);
    await restored.forget(guest,group);assert.equal((await restored.player(guest,p=>p)).coins,0);
  }finally{await rm(dir,{recursive:true,force:true});}
});
