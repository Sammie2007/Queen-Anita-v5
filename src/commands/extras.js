import os from 'node:os';
import { isIP } from 'node:net';
import { accountPrefs } from '../store.js';
import { isAdmin, participantIds, matches, normalizeJid } from '../identity.js';
import { ffmpegConvert,detect } from '../services/media.js';
import { runLocal } from '../services/local-tools.js';
import { WindowCounter } from '../services/limits.js';
const pick=(ctx,items)=>items[Math.floor(ctx.random()*items.length)];
const ownerOpts={role:'owner',category:'Owner'};
const groupOpts={role:'admin',category:'Group'};
const selfChat=ctx=>!ctx.group&&matches([normalizeJid(ctx.chat)],ctx.ownIds);
const clean=s=>s.replace(/[\p{Cc}\p{Cf}]/gu,'').trim();
export function registerExtras(add){
 const a=(name,description,handler,opts={})=>add({name,description,handler,category:'Tools',...opts});
 const fun=(name,description,handler,opts={})=>a(name,description,handler,{category:'Fun',...opts});
 const essential=(name,description,handler,opts={})=>a(name,description,handler,{category:'Essentials',...opts});
 const text=(name,description,transform,opts={})=>a(name,description,ctx=>ctx.reply(ctx.args?transform(ctx.args.slice(0,2000)):'Usage: '+ctx.config.prefix+name+' <text>'),opts);
 const banks={
  joke:['Why did the computer get cold? It left its Windows open.','Why was the math book sad? It had too many problems.','I wanted to tell a UDP joke, but you might not get it.'],
  quote:['Small steps still move you forward.','Make room for curiosity.','Practice today what you want to master tomorrow.'],
  fact:['An octopus has three hearts.','Venus takes longer to rotate once than to orbit the Sun.','Nigeria became independent in 1960.'],
  catfact:['Cats use their whiskers to sense nearby objects.','Cats can rotate their ears independently.'],
  dogfact:['Dogs have an especially strong sense of smell.','Dogs communicate with posture as well as sound.'],
  bored:['Draw something nearby.','Learn three words in a new language.','Try a five-minute puzzle.'],
  pickup:['Are you a keyboard? You are just my type.','Are you made of copper and tellurium? Because you are Cu-Te.'],
  roast:['Your loading screen has a loading screen.','Even your alarm clock needs a reminder.','Your Wi-Fi has more commitment than your study plan.'],
  truth:['What hobby would you love to try?','What is your funniest harmless mistake?'],
  dare:['Describe your day in exactly five words.','Draw a doodle with your non-dominant hand.'],
  wyr:['Would you rather explore the ocean or space?','Would you rather learn piano or guitar?'],
  wsg:['All good! What about you?','Ready for your next command.']
 };
 for(const [name,items] of Object.entries(banks))fun(name,'Random '+name+' from Sammie’s local collection',ctx=>ctx.reply(pick(ctx,items)));
 fun('meme','Original text meme',ctx=>ctx.reply('ME: '+pick(ctx,['I will sleep early.','Just one more command.','I have everything under control.'])+'\nALSO ME: '+pick(ctx,['Still debugging at midnight.','Starting another project.','Where did the time go?'])));
 fun('rate','Random playful rating of a thing',ctx=>ctx.reply(ctx.args?'For fun only: '+ctx.args.slice(0,150)+' — '+Math.floor(ctx.random()*101)+'%':'Enter a thing to rate.'));
 fun('ship','Random fictional compatibility game',ctx=>ctx.reply(ctx.args.includes('|')?'Just for fun (not a real assessment): '+ctx.args.slice(0,120)+' — '+Math.floor(ctx.random()*101)+'%':'Use '+ctx.config.prefix+'ship Name A | Name B.'));
 fun('hangman','Start or guess a letter in hangman',ctx=>{
  const k=ctx.chat+':'+ctx.sender,map=ctx.games.hangman;let g=map.get(k);
  if(!g||g.expires<ctx.now){
   if(ctx.args)return ctx.reply('Start hangman without a guess first.');
   if(map.size>=500)return ctx.reply('Game capacity reached.');
   g={word:pick(ctx,['banana','planet','guitar','lagos','coding','garden','puzzle']),letters:[],misses:0,expires:ctx.now+300000};map.set(k,g);
  }else if(ctx.args){
   const letter=ctx.args.toLowerCase();
   if(!/^[a-z]$/.test(letter))return ctx.reply('Guess one letter.');
   if(!g.letters.includes(letter)){g.letters.push(letter);if(!g.word.includes(letter))g.misses++;}
  }
  const solved=[...g.word].every(c=>g.letters.includes(c));
  if(solved||g.misses>=6){map.delete(k);return ctx.reply((solved?'You won! ':'Game over! ')+'Word: '+g.word);}
  return ctx.reply([...g.word].map(c=>g.letters.includes(c)?c:'_').join(' ')+'\nMistakes: '+g.misses+'/6 · Guess with '+ctx.config.prefix+'hangman a');
 });
 text('upper','Convert to uppercase',s=>s.toUpperCase());
 text('lower','Convert to lowercase',s=>s.toLowerCase());
 text('wordcount','Count words and characters',s=>'Words: '+s.trim().split(/\s+/u).length+'\nCharacters: '+[...s].length);
 text('b64encode','Encode text to Base64',s=>Buffer.from(s).toString('base64'));
 text('b64decode','Decode valid Base64 text',s=>/^(?:[A-Za-z0-9+/]{4})*(?:[A-Za-z0-9+/]{2}==|[A-Za-z0-9+/]{3}=)?$/.test(s)?Buffer.from(s,'base64').toString('utf8'):'Invalid Base64.');
 text('fancy','Convert ASCII letters to mathematical bold',s=>s.replace(/[a-zA-Z]/g,c=>String.fromCodePoint((c>='a'?0x1d41a-97:0x1d400-65)+c.charCodeAt(0))),{category:'Fun'});
 text('emojify','Add letter emoji to text',s=>s.slice(0,100).toUpperCase().replace(/[A-Z]/g,c=>String.fromCodePoint(0x1f1e6+c.charCodeAt(0)-65)+' '),{category:'Fun'});
 a('ip','Validate an IP address (no tracking or lookup)',ctx=>ctx.reply(isIP(ctx.args)?'Valid IPv'+isIP(ctx.args)+' address.':'Enter a valid IPv4 or IPv6 address.'));
 essential('alive','Show the running bot name',ctx=>ctx.reply(ctx.config.name+' is online ✓'));
 essential('botinfo','Actual running system and command count',ctx=>ctx.reply([ctx.config.name,'Owner: '+ctx.config.ownerName,'Commands registered: '+ctx.canonical.length,'Active for you: '+ctx.canonical.filter(c=>(!c.enabled||c.enabled(ctx))&&(c.role==='any'||c.role==='owner'&&ctx.owner||c.role==='group'&&ctx.group||c.role==='admin'&&ctx.group&&ctx.admin&&(ctx.groupEnabled||c.name==='group'))).length,'Uptime: '+Math.floor(process.uptime()/60)+' min','Runtime: Node '+process.version,'Platform: '+process.platform+'/'+process.arch,'Mode: '+(ctx.store.read(s=>s.mode)||ctx.config.mode)].join('\n')));
 essential('date','Local date',ctx=>ctx.reply(new Intl.DateTimeFormat('en-NG',{timeZone:ctx.config.timeZone,dateStyle:'full'}).format(new Date(ctx.now))));
 essential('jid','Show only your own chat identifier in self-chat',ctx=>ctx.reply(selfChat(ctx)?ctx.sender:'Use in your own self-chat.'),{role:'owner'});
 essential('wsgbot','Quick bot greeting',ctx=>ctx.reply('Hello from '+ctx.config.name+'!'));
 for(const mode of ['public','private'])a(mode,'Set '+mode+' bot mode',async ctx=>{await ctx.store.update(s=>{s.mode=mode;});return ctx.reply('Bot mode: '+mode);},ownerOpts);
 a('setprefix','Set a persistent command prefix',async ctx=>{
  if(!/^[^\s\w]{1,3}$/u.test(ctx.args)||/[\p{Cc}\p{Cf}]/u.test(ctx.args))return ctx.reply('Use 1–3 visible non-alphanumeric symbols, e.g. !');
  await ctx.store.update(s=>{(s.branding||={}).prefix=ctx.args;});return ctx.reply('Prefix changed to '+ctx.args+'. Try '+ctx.args+'menu.');
 },ownerOpts);
 a('setbotname','Set a persistent bot display name',async ctx=>{
  const name=clean(ctx.args);if(!name||name.length>60)return ctx.reply('Enter 1–60 visible characters.');
  await ctx.store.update(s=>{(s.branding||={}).name=name;});return ctx.reply('Bot name changed to '+name+'.');
 },ownerOpts);
 for(const [name,key,label] of [['autoread','autoRead','Read incoming commands'],['autotype','autoTyping','Show typing for incoming commands'],['anticall','antiCall','Reject incoming individual calls']]){
  a(name,'Toggle '+label.toLowerCase(),async ctx=>{
   if(!['on','off'].includes(ctx.args))return ctx.reply(label+': '+(accountPrefs(ctx.store,ctx.config)[key]?'on':'off')+'. Use on|off.');
   await ctx.store.update(s=>{(s.automation||={})[key]=ctx.args==='on';});return ctx.reply(label+': '+ctx.args);
  },ownerOpts);
 }
 a('setstatus','Change your WhatsApp profile About (not a story)',async ctx=>{
  if(!selfChat(ctx)||!ctx.args||ctx.args.length>139)return ctx.reply('In your self-chat, enter an About message of 1–139 characters.');
  if(typeof ctx.sock.updateProfileStatus!=='function')return ctx.reply('Your WhatsApp library does not support this action.');
  await ctx.sock.updateProfileStatus(ctx.args);return ctx.reply('Profile About updated.');
 },ownerOpts);
 a('memory','Show bot process memory',ctx=>ctx.reply('Bot RSS: '+Math.round(process.memoryUsage().rss/1048576)+' MiB\nJS heap used: '+Math.round(process.memoryUsage().heapUsed/1048576)+' MiB'),ownerOpts);
 a('osinfo','Show non-identifying runtime information',ctx=>ctx.reply(process.platform+' / '+process.arch+'\nNode: '+process.version+'\nLogical CPUs: '+os.availableParallelism()),ownerOpts);
 a('listbots','Show this instance (no other sessions)',ctx=>ctx.reply('1 configured account instance: '+ctx.config.name),ownerOpts);
 a('status','Show this bot’s status',ctx=>ctx.reply(ctx.config.name+': online\nMode: '+(ctx.store.read(s=>s.mode)||ctx.config.mode)));
 a('store','Record a private text note in your own self-chat',async ctx=>{
  if(!selfChat(ctx)||!ctx.args||ctx.args.length>500)return ctx.reply('Use in self-chat with 1–500 characters of your own note.');
  const ok=await ctx.store.update(s=>{s.notes||=[];if(s.notes.length>=20)return false;s.notes.push(ctx.args);return true;});
  return ctx.reply(ok?'Private text note saved.':'20-note limit reached. Use storeclear yes.');
 },ownerOpts);
 a('storelist','List your private text notes',ctx=>ctx.reply(selfChat(ctx)?(ctx.store.read(s=>s.notes)||[]).map((x,i)=>(i+1)+'. '+x).join('\n').slice(0,6500)||'No notes.':'Use in your own self-chat.'),ownerOpts);
 a('storeclear','Clear your private text notes',async ctx=>{
  if(!selfChat(ctx)||ctx.args!=='yes')return ctx.reply('In self-chat, use storeclear yes.');
  await ctx.store.update(s=>{s.notes=[];});return ctx.reply('Private text notes deleted.');
 },ownerOpts);
 a('members','Count members in this group',ctx=>ctx.reply('Members: '+ctx.meta.participants.length),{role:'group',category:'Group'});
 a('admins','Count current group admins',ctx=>ctx.reply('Admins: '+ctx.meta.participants.filter(isAdmin).length),{role:'group',category:'Group'});
 a('adminbadge','Check your own group admin role',ctx=>ctx.reply(ctx.admin?'You are a group admin.':'You are a group member.'),{role:'group',category:'Group'});
 const announcements=new WindowCounter({windowMs:600000,maxKeys:400});
 for(const [name,adminsOnly,aliases] of [['tagall',false,['everyone']],['tagadmins',true,[]]]){
  a(name,'One confirmed visible group announcement',async ctx=>{
   const message=/^yes\s*\|\s*(.{1,500})$/su.exec(ctx.args)?.[1];
   if(!message)return ctx.reply('Use '+ctx.config.prefix+name+' yes | announcement (one per 10 min, maximum 30 visible mentions).');
   const ids=ctx.meta.participants.filter(p=>!adminsOnly||isAdmin(p)).map(p=>participantIds(p)[0]).filter(Boolean);
   if(!ids.length||ids.length>30)return ctx.reply('This command is limited to 1–30 recipients; use a normal group announcement instead.');
   if(announcements.hit(ctx.chat,ctx.now)>1)return ctx.reply('One announcement per 10 minutes.');
   return ctx.send({text:message+'\n'+ids.map(id=>'@'+id.split('@')[0]).join(' '),mentions:ids});
  },{...groupOpts,aliases});
 }
 a('qr','Generate a QR code from explicit text with local qrencode',async ctx=>{
  if(!ctx.args||ctx.args.length>500)return ctx.reply('Enter 1–500 characters of text or a link.');
  try{const image=await ctx.withMedia(()=>runLocal('qrencode',['-t','PNG','-o','-','-s','6'],Buffer.from(ctx.args),ctx.config.maxMedia));
   if(detect(image)!=='png')throw Error('Invalid PNG.');return ctx.send({image,caption:'QR code'});
  }catch{return ctx.reply('QR generation needs the optional qrencode executable. Install it in Termux and retry.');}
 });
 a('ocr','Read text from an ordinary image with local Tesseract',async ctx=>{
  if(!ctx.media||!['image','sticker'].includes(ctx.media.kind))return ctx.reply('Attach or quote an ordinary image you have permission to process.');
  try{const result=await ctx.withMedia(async()=>runLocal('tesseract',['stdin','stdout','-l','eng'],await ffmpegConvert(await ctx.readMedia(ctx.media),'image',ctx.config)));
   return ctx.reply(result.toString('utf8').trim().slice(0,6000)||'No readable text found.');
  }catch{return ctx.reply('OCR needs the optional Tesseract executable, English language data and FFmpeg. Install them locally and retry.');}
 },{category:'Media'});
 a('quotecard','Format an original text quote card',ctx=>ctx.reply(ctx.args?'╭─ '+ctx.config.name+' ─╮\n“'+ctx.args.slice(0,500)+'”\n╰────────────╯':'Enter your own quote.'),{category:'Media'});
 a('welcomecard','Create a text welcome card',ctx=>ctx.reply('✦ WELCOME ✦\n'+(ctx.args.slice(0,180)||'Welcome to the community!')+'\n— '+ctx.config.name),{category:'Media'});
}
