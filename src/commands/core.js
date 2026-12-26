import { accountPrefs } from '../store.js';
export function allowed(c,ctx) {
  if (c.enabled && !c.enabled(ctx)) return false;
  if (c.role === 'owner') return ctx.owner;
  if (c.role === 'admin') return ctx.group && ctx.admin && (c.name==='group'||ctx.groupEnabled);
  if (c.role === 'group') return ctx.group;
  return true;
}
export function menu(ctx, category = '') {
  const list=ctx.canonical.filter(c=>allowed(c,ctx) && (!category || c.category.toLowerCase()===category.toLowerCase()));
  const sections = [...new Set(list.map(c=>c.category))];
  return [
    '╭─── ✦ '+ctx.config.name+' ✦ ───╮',
    '  Your WhatsApp companion',
    '  Owner: '+ctx.config.ownerName+' · Prefix: '+ctx.config.prefix,
    '  Mode: '+(ctx.store.read(s=>s.mode)||ctx.config.mode),
    '  Available: '+list.length+' · Registered: '+ctx.canonical.length,
    '  Details: '+ctx.config.prefix+'menu <category>',
    '╰────────────────────╯',
    ...sections.flatMap(s=>['\n▸ '+s.toUpperCase(),...(category?list.filter(c=>c.category===s).map(c=>'  '+ctx.config.prefix+c.name+' — '+c.description):[list.filter(c=>c.category===s).map(c=>ctx.config.prefix+c.name).join('  ')])]),
    ...(list.length?[]:['No commands in that category.'])
  ].join('\n');
}
export function registerCore(add) {
  const a=(name,description,handler,opts={})=>add({name,description,handler,category:'Essentials',...opts});
  a('menu','Show available commands',ctx=>ctx.reply(menu(ctx,ctx.args)),{aliases:['help','commands']});
  a('ping','Check responsiveness',ctx=>ctx.reply('Pong! 🟢'));
  a('about','Bot information',ctx=>ctx.reply(ctx.config.name+' v1.0 · Original by '+ctx.config.ownerName+'\nNo third-party code loader.'));
  a('owner','Show owner name',ctx=>ctx.reply('Owner: '+ctx.config.ownerName));
  a('pair','Private setup instructions for your own bot',ctx=>ctx.reply('Set up your own private Sammie-MD instance using the clean project guide:\nhttps://github.com/Sammie2007/Queen-Anita-v5/tree/security/clean-starter#quick-start--linux-windows-macos-or-android-termux\nRun npm run pair on your own device and approve linking in your own WhatsApp. Do not send your number, linking code, or session in this chat. This command does not link accounts.'));
  a('uptime','Show runtime uptime',ctx=>ctx.reply('Uptime: '+Math.floor(process.uptime()/60)+' min '+Math.floor(process.uptime()%60)+' sec'),{aliases:['runtime']});
  a('countdown','Time remaining until a specified ISO date',ctx=>{
    if(!/^\d{4}-\d{2}-\d{2}$/.test(ctx.args))return ctx.reply('Use '+ctx.config.prefix+'countdown YYYY-MM-DD (UTC).');
    const date=new Date(ctx.args+'T00:00:00Z');
    if(!Number.isFinite(date.getTime())||date.toISOString().slice(0,10)!==ctx.args)return ctx.reply('Enter a valid date.');
    const minutes=Math.floor((date.getTime()-ctx.now)/60000);
    return ctx.reply(minutes<0?'That date has passed.':Math.floor(minutes/1440)+' days, '+Math.floor(minutes%1440/60)+' hours, '+minutes%60+' minutes remaining (UTC).');
  });
  a('filesize','Read the reported size of ordinary attached/quoted media',ctx=>{
    const bytes=Number(ctx.media?.message?.fileLength?.toString?.());
    return ctx.reply(Number.isSafeInteger(bytes)&&bytes>=0?'Reported file size: '+bytes.toLocaleString('en-US')+' bytes ('+(bytes/1048576).toFixed(2)+' MiB).':'Attach or reply to media with a reported size.');
  });
  a('echo','Repeat your text',ctx=>ctx.reply(ctx.args?ctx.args.slice(0,500):'Usage: '+ctx.config.prefix+'echo <text>'));
  a('time','Local date and time',ctx=>ctx.reply(new Intl.DateTimeFormat('en-NG',{timeZone:ctx.config.timeZone,dateStyle:'full',timeStyle:'short'}).format(new Date())));
  a('calc','Calculate two numbers',ctx=>{
    const match = /^(-?\d+(?:\.\d+)?)\s*([+\-*/%])\s*(-?\d+(?:\.\d+)?)$/.exec(ctx.args);
    if(!match)return ctx.reply('Example: '+ctx.config.prefix+'calc 25 * 4');
    const x=Number(match[1]),y=Number(match[3]);
    const ops={'+':()=>x+y,'-':()=>x-y,'*':()=>x*y,'/':()=>x/y,'%':()=>x%y};
    const v=ops[match[2]]();return ctx.reply(Number.isFinite(v)?String(v):'Result is not finite.');
  });
  a('choose','Choose from options separated by |',ctx=>{
    const arr=ctx.args.split('|').map(x=>x.trim()).filter(Boolean).slice(0,20);
    return ctx.reply(arr.length<2?'Give at least two choices separated by |.':arr[Math.floor(ctx.random()*arr.length)]);
  });
  a('poll','Create a poll: question | option | option',async ctx=>{
    const [name,...values]=ctx.args.split('|').map(x=>x.trim()).filter(Boolean);
    if(!name||name.length>200||values.length<2||values.length>10||values.some(x=>x.length>100)||new Set(values).size!==values.length)return ctx.reply('Use: '+ctx.config.prefix+'poll Question | Option A | Option B (2–10 unique options).');
    if(ctx.group&&!ctx.admin)return ctx.reply('Only group admins can create bot polls.');
    return ctx.send({poll:{name,values,selectableCount:1}});
  });
  a('afk','Set an away message',async ctx=>{
    const k=ctx.store.key('afk',ctx.chat,ctx.sender);
    await ctx.store.update(s=>{s.afk[k]={reason:ctx.args.slice(0,100),at:ctx.now}});
    return ctx.reply('Away mode enabled for this chat. Send .back to clear it.'.replace('.back',ctx.config.prefix+'back'));
  });
  a('back','Clear away mode',async ctx=>{await ctx.store.update(s=>{delete s.afk[ctx.store.key('afk',ctx.chat,ctx.sender)]});return ctx.reply('Welcome back!');});
  a('forgetme','Erase your bot profile and this chat’s records',async ctx=>{await ctx.store.forget(ctx.sender,ctx.chat);return ctx.reply('Removed your saved game profile, clan membership and away/warning records for this chat.');});
  a('mode','Set private or public mode',async ctx=>{
    if(!['private','public'].includes(ctx.args))return ctx.reply('Usage: '+ctx.config.prefix+'mode private|public');
    await ctx.store.update(s=>{s.mode=ctx.args});return ctx.reply('Bot mode: '+ctx.args+'. In private mode, only the owner and explicitly allowed group members can use commands. Group automation remains opt-in.');
  },{role:'owner',category:'Owner'});
  for(const [name,key,label,description] of [
    ['autoview','autoViewStatus','Automatic status viewing','Turn new status viewing on or off'],
    ['autostatusreact','autoStatusReact','Automatic status reactions (limited to ten per hour)','Turn automatic hearts on new statuses on/off'],
    ['autoreact','commandReact','Owner and allowed-member command reactions','Turn command acknowledgments on or off']
  ]){
    a(name,description,async ctx=>{
      const status=accountPrefs(ctx.store,ctx.config)[key];
      if(!ctx.args)return ctx.reply(label+': '+(status?'on':'off')+'. Use '+ctx.config.prefix+name+' on|off.');
      if(!['on','off'].includes(ctx.args.toLowerCase()))return ctx.reply('Usage: '+ctx.config.prefix+name+' on|off');
      const enabled=ctx.args.toLowerCase()==='on';
      await ctx.store.update(s=>{(s.automation||={})[key]=enabled;});
      return ctx.reply(label+': '+(enabled?'on':'off')+(name==='autoview'&&enabled?'. New statuses will be marked viewed according to WhatsApp receipt settings.':''));
    },{role:'owner',category:'Owner',aliases:name==='autoview'?['autoviewstatus']:[]});
  }
  a('settings','Show non-secret settings',ctx=>{
    const prefs=accountPrefs(ctx.store,ctx.config);
    return ctx.reply('Name: '+ctx.config.name+'\nPrefix: '+ctx.config.prefix+'\nMode: '+(ctx.store.read(s=>s.mode)||ctx.config.mode)+'\nAI: '+(ctx.config.aiKey&&ctx.config.aiModel&&ctx.config.aiEndpoint?'configured':'off')+'\nAuto-read: '+prefs.autoRead+'\nAuto-typing: '+prefs.autoTyping+'\nAuto-view status: '+(prefs.autoViewStatus?'on':'off')+'\nAutomatic status reactions: '+(prefs.autoStatusReact?'on':'off')+'\nOwner/allowed-member command reactions: '+(prefs.commandReact?'on':'off'));
  },{role:'owner',category:'Owner',aliases:['botsettings']});
}
