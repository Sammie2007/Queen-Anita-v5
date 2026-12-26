import { participantIds } from '../identity.js';

const safeName=s=>/^[A-Za-z][A-Za-z0-9 _-]{1,19}$/.test(s.trim());
const level=xp=>1+Math.floor(xp/50);
const petTypes=['cat','dog','fox','owl'];
const clanList=(state,key)=>state.clans?.[key]||[];
export function registerRpg(add){
  const a=(name,description,handler,opts={})=>add({name,description,handler,category:'RPG',...opts});
  a('register','Opt in to a game nickname and group rankings',async ctx=>{
    if(!safeName(ctx.args))return ctx.reply('Choose a nickname of 2–20 letters, digits, spaces, underscores or hyphens. Your nickname and game XP can appear on the group leaderboard; do not use your real phone number.');
    await ctx.store.player(ctx.sender,p=>{p.nickname=ctx.args.trim();});
    return ctx.reply('Game nickname saved. Use '+ctx.config.prefix+'unregister to hide it and opt out of rankings.');
  });
  a('unregister','Remove your game nickname from rankings',async ctx=>{
    await ctx.store.player(ctx.sender,p=>{delete p.nickname;});
    return ctx.reply('Nickname removed. Your private game progress is unchanged.');
  });
  a('rank','Show level and XP to next level',async ctx=>{
    const p=await ctx.store.player(ctx.sender,p=>p);
    return ctx.reply('Level '+level(p.xp)+' · XP '+p.xp+'\nNext level in '+(50-p.xp%50)+' XP.');
  },{aliases:['level']});
  a('leaderboard','Show opted-in players in this group',ctx=>{
    const rows=ctx.store.read(state=>ctx.meta.participants.flatMap(part=>{
      const players=participantIds(part).map(id=>state.players[ctx.store.key('player',id)]).filter(p=>p?.nickname&&safeName(p.nickname));
      const p=players.sort((a,b)=>b.xp-a.xp)[0];
      return p?[{name:p.nickname,xp:p.xp}]:[];
    }).sort((a,b)=>b.xp-a.xp).slice(0,10));
    return ctx.reply(rows.length?'Group game rankings\n'+rows.map((p,i)=>(i+1)+'. '+p.name+' — '+p.xp+' XP').join('\n'):'No opted-in players yet. Use '+ctx.config.prefix+'register <nickname>.');
  },{role:'group'});
  a('adopt','Adopt a fictional virtual pet for 25 coins',async ctx=>{
    const kind=ctx.args.toLowerCase();
    if(!petTypes.includes(kind))return ctx.reply('Choose '+petTypes.join(', ')+'. Adoption costs 25 virtual coins.');
    return ctx.reply(await ctx.store.player(ctx.sender,p=>{
      if(p.pet)return 'You already have a pet. Use '+ctx.config.prefix+'pet.';
      if(p.coins<25)return 'You need 25 virtual coins.';
      p.coins-=25;p.pet={kind,energy:100,xp:0,trainedAt:0};
      return 'You adopted a virtual '+kind+'!';
    }));
  });
  a('pet','Check your virtual pet',async ctx=>{
    const p=await ctx.store.player(ctx.sender,p=>p);
    return ctx.reply(p.pet?'Pet: '+p.pet.kind+'\nEnergy: '+p.pet.energy+'/100\nTraining XP: '+p.pet.xp:'No pet yet. Use '+ctx.config.prefix+'adopt cat.');
  });
  a('feedpet','Spend 5 virtual coins to feed your pet',async ctx=>ctx.reply(await ctx.store.player(ctx.sender,p=>{
    if(!p.pet)return 'Adopt a pet first.';
    if(p.pet.energy===100)return 'Your pet is already full of energy.';
    if(p.coins<5)return 'You need 5 virtual coins.';
    p.coins-=5;p.pet.energy=Math.min(100,p.pet.energy+30);
    return 'Pet energy: '+p.pet.energy+'/100.';
  })));
  a('trainpet','Train your virtual pet every 10 minutes',async ctx=>ctx.reply(await ctx.store.player(ctx.sender,p=>{
    if(!p.pet)return 'Adopt a pet first.';
    if(p.pet.trainedAt&&ctx.now-p.pet.trainedAt<600000)return 'Your pet needs to rest for 10 minutes between training sessions.';
    if(p.pet.energy<20)return 'Feed your pet before training.';
    p.pet.energy-=20;p.pet.xp+=10;p.pet.trainedAt=ctx.now;p.xp+=2;
    return '+10 pet XP, +2 game XP. Pet energy: '+p.pet.energy+'/100.';
  })));
  a('clan','Create, join, view, leave or complete a clan mission',async ctx=>{
    const [action,...rest]=ctx.args.trim().split(/\s+/),name=rest.join(' '),groupKey=ctx.store.key('clan-group',ctx.chat),memberKey=ctx.store.key('clan-member',ctx.chat,ctx.sender);
    const help='Use '+ctx.config.prefix+'clan create <name>, join <name>, status, mission, or leave.';
    if(!['create','join','status','mission','leave'].includes(action))return ctx.reply(help);
    if(['create','join'].includes(action)&&!safeName(name))return ctx.reply('Clan name must be 2–20 letters, digits, spaces, underscores or hyphens.');
    if(action==='status'){
      const clan=ctx.store.read(s=>clanList(s,groupKey).find(c=>Object.hasOwn(c.members,memberKey)));
      return ctx.reply(clan?'Clan: '+clan.name+'\nMembers: '+Object.keys(clan.members).length+'\nLevel: '+level(clan.xp)+' · XP '+clan.xp:'You have not joined a clan in this group.');
    }
    return ctx.reply(await ctx.store.update(s=>{
      const list=(s.clans||={})[groupKey]||=[];
      const existing=list.find(c=>Object.hasOwn(c.members,memberKey));
      if(action==='leave'){
        if(!existing)return 'You are not in a clan in this group.';
        delete existing.members[memberKey];
        if(!Object.keys(existing.members).length)list.splice(list.indexOf(existing),1);
        return 'You left the clan.';
      }
      if(action==='mission'){
        if(!existing)return 'Join a clan first.';
        const member=existing.members[memberKey];
        if(member.lastMission&&ctx.now-member.lastMission<1800000)return 'Next clan mission is available in 30 minutes.';
        member.lastMission=ctx.now;existing.xp+=12;
        return 'Clan mission completed. +12 shared XP. Clan level '+level(existing.xp)+'.';
      }
      if(existing)return 'Leave your current clan first.';
      const found=list.find(c=>c.name.toLowerCase()===name.toLowerCase());
      if(action==='create'){
        if(found)return 'That clan name already exists in this group.';
        if(list.length>=10)return 'This group has reached the 10-clan limit.';
        list.push({name,xp:0,members:{[memberKey]:{lastMission:0}}});
        return 'Clan created: '+name+'. Other players can join with '+ctx.config.prefix+'clan join '+name+'.';
      }
      if(!found)return 'Clan not found in this group.';
      if(Object.keys(found.members).length>=30)return 'This clan is full.';
      found.members[memberKey]={lastMission:0};
      return 'You joined '+found.name+'.';
    }));
  },{role:'group'});
  a('clans','List the clans in this group',ctx=>{
    const list=ctx.store.read(s=>[...clanList(s,ctx.store.key('clan-group',ctx.chat))].sort((a,b)=>b.xp-a.xp).map(c=>({name:c.name,xp:c.xp,people:Object.keys(c.members).length})));
    return ctx.reply(list.length?list.map(c=>c.name+' · Level '+level(c.xp)+' · '+c.people+' members').join('\n'):'No clans in this group yet.');
  },{role:'group'});
}
