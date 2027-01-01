const questions=[
  ['What is 9 × 7?','63'],['What is the capital of Nigeria?','abuja'],
  ['How many sides does a hexagon have?','6'],['Which planet is closest to the Sun?','mercury'],
  ['What is the chemical symbol for gold?','au'],['How many minutes are in two hours?','120'],
  ['What is 144 divided by 12?','12'],['What is the largest ocean on Earth?','pacific']
];
const winning=[[0,1,2],[3,4,5],[6,7,8],[0,3,6],[1,4,7],[2,5,8],[0,4,8],[2,4,6]];
const boardText=b=>[0,3,6].map(i=>b.slice(i,i+3).map((v,x)=>v||String(i+x+1)).join(' │ ')).join('\n─────────\n');
const SHOP={potion:40,shield:80,sword:100};
const duration=ms=>Math.max(1,Math.ceil(ms/60000))+' min';
export function registerFun(add){
  const a=(name,description,handler,opts={})=>add({name,description,category:'Games',handler,...opts});
  a('dice','Roll a die',ctx=>ctx.reply('🎲 '+(Math.floor(ctx.random()*6)+1)),{aliases:['roll']});
  a('coin','Flip a coin',ctx=>ctx.reply(ctx.random()<0.5?'Heads':'Tails'),{aliases:['flip']});
  a('rps','Rock, paper or scissors',ctx=>{
    const options=['rock','paper','scissors'],y=ctx.args.toLowerCase(),x=options[Math.floor(ctx.random()*3)];
    if(!options.includes(y))return ctx.reply('Choose rock, paper or scissors.');
    return ctx.reply('I chose '+x+'. '+(y===x?'Draw!':options[(options.indexOf(y)+2)%3]===x?'You win!':'I win!'));
  });
  a('quiz','Start a trivia question',ctx=>{
    const key=ctx.chat+':'+ctx.sender;const q=questions[Math.floor(ctx.random()*questions.length)];
    if(ctx.games.quiz.size>=500&&!ctx.games.quiz.has(key))return ctx.reply('Quiz capacity reached; try later.');
    ctx.games.quiz.set(key,{answer:q[1],expires:ctx.now+120000});
    return ctx.reply(q[0]+'\nUse '+ctx.config.prefix+'answer <answer> within 2 minutes.');
  });
  a('math','Start an arithmetic quiz: easy, medium, hard',ctx=>{
    const mode=ctx.args.toLowerCase()||'easy';
    if(!['easy','medium','hard'].includes(mode))return ctx.reply('Use '+ctx.config.prefix+'math easy|medium|hard.');
    const n=(lo,hi)=>lo+Math.floor(ctx.random()*(hi-lo+1));
    let x,y,answer,question;
    if(mode==='easy'){x=n(2,30);y=n(1,30);answer=x+y;question=x+' + '+y;}
    else if(mode==='medium'){x=n(2,20);y=n(2,20);answer=x*y;question=x+' × '+y;}
    else{const a=n(3,20),b=n(3,20),c=n(2,15);answer=a*b-c;question='('+a+' × '+b+') − '+c;}
    const key=ctx.chat+':'+ctx.sender;
    if(ctx.games.quiz.size>=500&&!ctx.games.quiz.has(key))return ctx.reply('Quiz capacity reached; try again later.');
    ctx.games.quiz.set(key,{answer:String(answer),expires:ctx.now+120000});
    return ctx.reply('Solve: '+question+'\nUse '+ctx.config.prefix+'answer <number> within two minutes.');
  });
  a('answer','Answer your active quiz',async ctx=>{
    const key=ctx.chat+':'+ctx.sender,q=ctx.games.quiz.get(key);
    if(!q||ctx.now>q.expires){ctx.games.quiz.delete(key);return ctx.reply('No active quiz. Start with '+ctx.config.prefix+'quiz.');}
    ctx.games.quiz.delete(key);
    if(ctx.args.toLowerCase().trim()!==q.answer)return ctx.reply('Incorrect. Answer: '+q.answer);
    await ctx.store.player(ctx.sender,p=>{p.coins+=15;p.xp+=5;});return ctx.reply('Correct! +15 virtual coins, +5 XP.');
  });
  a('ttt','Start tic-tac-toe against the bot',ctx=>{
    const key=ctx.chat+':'+ctx.sender;const b=Array(9).fill('');
    if(ctx.games.ttt.size>=500&&!ctx.games.ttt.has(key))return ctx.reply('Game capacity reached; try later.');
    ctx.games.ttt.set(key,{b,expires:ctx.now+600000});
    return ctx.reply(boardText(b)+'\nYou are X. Use '+ctx.config.prefix+'move 1–9.');
  },{aliases:['tictactoe']});
  a('move','Play a tic-tac-toe square',async ctx=>{
    const key=ctx.chat+':'+ctx.sender,g=ctx.games.ttt.get(key),n=Number(ctx.args)-1;
    if(!g||g.expires<ctx.now){ctx.games.ttt.delete(key);return ctx.reply('Start a game with '+ctx.config.prefix+'ttt.');}
    if(!Number.isInteger(n)||n<0||n>8||g.b[n])return ctx.reply('Choose a free square from 1 to 9.');
    const b=g.b,win=v=>winning.some(line=>line.every(i=>b[i]===v));b[n]='X';
    if(win('X')){ctx.games.ttt.delete(key);await ctx.store.player(ctx.sender,p=>{p.coins+=20;p.xp+=10;});return ctx.reply(boardText(b)+'\nYou win! +20 virtual coins.');}
    if(b.every(Boolean)){ctx.games.ttt.delete(key);return ctx.reply(boardText(b)+'\nDraw!');}
    const free=b.map((v,i)=>v?-1:i).filter(i=>i>=0);
    b[free[Math.floor(ctx.random()*free.length)]]='O';
    if(win('O')||b.every(Boolean)){ctx.games.ttt.delete(key);return ctx.reply(boardText(b)+(win('O')?'\nBot wins!':'\nDraw!'));}
    return ctx.reply(boardText(b)+'\nYour turn.');
  });
  a('cancelgame','Cancel your active game',ctx=>{const k=ctx.chat+':'+ctx.sender;ctx.games.quiz.delete(k);ctx.games.ttt.delete(k);ctx.games.hangman.delete(k);return ctx.reply('Game cancelled.');});
  const r=(name,description,handler,opts={})=>a(name,description,handler,{category:'RPG',...opts});
  r('profile','Virtual game profile',async ctx=>{
    const p=await ctx.store.player(ctx.sender,p=>p);
    return ctx.reply((p.nickname?'Player: '+p.nickname+'\n':'')+'Level '+(1+Math.floor(p.xp/50))+' · XP '+p.xp+'\nVirtual coins: '+p.coins+'\nHealth: '+p.health+'/100');
  },{aliases:['balance','wallet']});
  r('daily','Claim daily virtual rewards',async ctx=>{
    const result=await ctx.store.player(ctx.sender,p=>{
      if(ctx.now-p.daily<86400000&&p.daily)return 'Next reward in '+duration(86400000-(ctx.now-p.daily));
      p.daily=ctx.now;p.coins+=50;p.xp+=5;return '+50 virtual coins and +5 XP.';
    });return ctx.reply(result);
  });
  r('work','Earn virtual coins every 30 min',async ctx=>{
    const result=await ctx.store.player(ctx.sender,p=>{
      if(p.work&&ctx.now-p.work<1800000)return 'Rest for '+duration(1800000-(ctx.now-p.work));
      p.work=ctx.now;const n=10+Math.floor(ctx.random()*21);p.coins+=n;p.xp+=3;return 'You earned '+n+' virtual coins.';
    });return ctx.reply(result);
  });
  r('hunt','Go on a fictional RPG adventure',async ctx=>{
    const result=await ctx.store.player(ctx.sender,p=>{
      if(p.hunt&&ctx.now-p.hunt<300000)return 'Next adventure in '+duration(300000-(ctx.now-p.hunt));
      if(p.health<15)return 'You need a potion before adventuring.';
      p.hunt=ctx.now;const n=(p.items.sword?20:10)+Math.floor(ctx.random()*20);
      p.health=Math.max(0,p.health-(p.items.shield?4:12));p.coins+=n;p.xp+=8;
      return 'Adventure complete: +'+n+' coins, +8 XP. Health '+p.health+'/100.';
    });return ctx.reply(result);
  });
  r('shop','Show virtual RPG items',ctx=>ctx.reply(Object.entries(SHOP).map(([x,n])=>x+' — '+n+' coins').join('\n')+'\nThese items have no real monetary value.'));
  r('buy','Buy one virtual item',async ctx=>{
    const item=ctx.args.toLowerCase();
    if(!Object.hasOwn(SHOP,item))return ctx.reply('Choose potion, shield or sword.');
    const result=await ctx.store.player(ctx.sender,p=>{
      if(p.coins<SHOP[item])return 'Not enough virtual coins.';
      if(item!=='potion'&&p.items[item])return 'You already own it.';
      p.coins-=SHOP[item];p.items[item]=(p.items[item]||0)+1;return 'Purchased '+item+'.';
    });return ctx.reply(result);
  });
  r('heal','Use a virtual healing potion',async ctx=>{
    const result=await ctx.store.player(ctx.sender,p=>{
      if(!p.items.potion)return 'Buy a potion with '+ctx.config.prefix+'buy potion.';
      p.items.potion--;p.health=Math.min(100,p.health+35);return 'Healed to '+p.health+'/100.';
    });return ctx.reply(result);
  });
  r('inventory','Show your virtual items',async ctx=>{
    const p=await ctx.store.player(ctx.sender,p=>p);return ctx.reply(Object.entries(p.items).filter(([,n])=>n>0).map(([k,n])=>k+' × '+n).join('\n')||'Your inventory is empty.');
  });
}
