import { randomBytes } from 'node:crypto';
import { boundedCache } from '../services/limits.js';
import { analyzeGames, eligible, hfReady, parseRequest } from '../services/sporty-ai.js';
import { SlipError, codeLink, compare, createShare, discover, extractCodes, fixtures, lookup, pick, stamp, verify } from '../services/sporty.js';

const personal=c=>c.owner&&c.selfChat&&!c.group;
const footer='18+ · A code only saves a slip. No stake or bet placed.';
const markets='1 home · X draw · 2 away\n1X / 12 / X2 double chance · GG / NG both teams score yes / no · O2.5 / U2.5 total goals';
const help=p=>[
  '*SportyBet Nigeria*  ·  self-chat',
  p+'aibook 2 epl  —  Sammie-AI analyzes up to six games and drafts up to two selections',
  p+'codes  —  search three public sources',
  p+'codes <text>  —  extract locally, or reply to a message',
  p+'checkcode CODE  —  inspect a slip',
  p+'sbmatches  —  upcoming football, next 72 hours',
  p+'sbbook ID:1 ID:X  —  preview your picks',
  p+'sbrebook CODE 1,3  —  reuse selected rows from a slip',
  '',markets,'','Confirm only after reviewing the preview. Prices can change.',footer
].join('\n');
const row=(l,i)=>[
  (i+1)+'. '+l.teams+(l.active?'':' · unavailable'),
  l.market+' · '+l.pick+(Number.isFinite(l.odds)?' @ '+l.odds:''),
  l.active?stamp(l.time)+' WAT':''
].filter(Boolean).join('\n');
const inputError=message=>{throw new SlipError(message);};

export function registerSporty(add){
  const pages=boundedCache(6,45000), seen=boundedCache(500,10*60000);
  const drafts=boundedCache(4,2*60000), feeds=boundedCache(1,120000);
  const command=(name,description,run,aliases=[],enabled=personal)=>add({
    name,aliases,description,role:'owner',category:'Sports',enabled,
    handler:async ctx=>{
      if(!personal(ctx))return;
      let result;
      try {result=await ctx.withAI(()=>run(ctx,ctx.config.prefix,ctx.args.trim()));}
      catch(e){result=e instanceof SlipError?e.message:'Could not load SportyBet Nigeria data. Try again later or open https://www.sportybet.com/ng/';}
      return ctx.reply(result);
    }
  });
  command('sporty','SportyBet Nigeria commands and examples',(_,p)=>help(p),['sportybet']);
  command('codes','Find public SportyBet codes or extract codes from a message',async(ctx,p,args)=>{
    const input=args||ctx.quotedText;
    if(input){
      const list=extractCodes(input);
      return list.length?['*Found in your text · unchecked*',...list,p+'checkcode '+list[0],footer].join('\n'):'No six-character SportyBet codes found. Paste the code or a sharing link.';
    }
    let result=feeds.get('public',ctx.now);
    if(!result){
      result=await discover(ctx.fetcher);
      if(result.items.length)feeds.set('public',result,ctx.now);
    }
    if(!result.items.length)return 'No codes found across '+result.reachable+'/3 reachable sources. Paste a message after '+p+'codes to scan it locally.';
    const sample=result.items.slice(0,3);
    const checks=await Promise.allSettled(sample.map(x=>lookup(ctx.fetcher,x.code,ctx.now)));
    const lines=result.items.map(({code,source},i)=>{
      const slip=checks[i]?.value;
      const state=slip?(slip.ready?slip.legs.length+' open picks':'expired or unavailable'):(checks[i]?'could not verify':'unchecked');
      return code+' · '+source+' · '+state;
    });
    return ['*Public codes · Nigeria*  '+result.reachable+'/3 sources',...lines,'',
      'Inspect with '+p+'checkcode CODE','Public posts can be stale. No outcome is guaranteed.',footer].join('\n');
  },['sportycodes','betcodes']);
  command('checkcode','Inspect a SportyBet code, e.g. checkcode CODE page 2',async(ctx,p,args)=>{
    const m=/^([a-z0-9]{6})(?:\s+page\s+(\d{1,3}))?$/i.exec(args);
    if(!m)return 'Try '+p+'checkcode CODE with a six-character code.';
    const code=m[1].toUpperCase(),page=Number(m[2]||1);
    const slip=await lookup(ctx.fetcher,code,ctx.now);
    const max=Math.ceil(slip.legs.length/10);
    if(!page||page>max)return 'Choose page 1–'+max;
    const start=(page-1)*10;
    return ['*'+code+'*  ·  '+slip.legs.length+' picks  ·  '+page+'/'+max,
      slip.expired?'Expired':slip.ready?'Open at last check':'Some picks unavailable'+(slip.missing?' · '+slip.missing+' missing':''),
      ...slip.legs.slice(start,start+10).map((l,i)=>row(l,start+i)),
      ...(page<max?['Next  '+p+'checkcode '+code+' page '+(page+1)]:[]),
      codeLink(code),footer].join('\n\n');
  },['checkslip']);
  async function load(ctx,page,fresh=false){
    let data=!fresh&&pages.get(page,ctx.now);
    if(!data){
      data=await fixtures(ctx.fetcher,page,ctx.now);
      pages.set(page,data,ctx.now);
    }
    return data;
  }
  command('sbmatches','Browse upcoming football by team or league, e.g. sbmatches Arsenal or sbmatches page 2',async(ctx,p,args)=>{
    const m=/^(.*?)(?:\bpage\s+(\d{1,3}))?$/i.exec(args);
    if(!m||m[1].length>55||/\bpage\b/i.test(m[1]))return 'Try '+p+'sbmatches page 2';
    const term=m[1].trim().toLowerCase(),page=Number(m[2]||1);
    if(page<1||page>100)return 'Choose a page from 1 to 100.';
    const batch=Math.ceil(page/5),first=await load(ctx,term?1:batch);
    let events=first.events;
    if(term){
      const more=await Promise.all(Array.from({length:Math.min(3,first.pages)-1},(_,i)=>load(ctx,i+2)));
      events=[...events,...more.flatMap(r=>r.events)].filter(e=>(e.teams+' '+e.league).toLowerCase().includes(term));
    }
    const offset=(term?page-1:(page-1)%5)*10;
    const list=events.slice(offset,offset+10).filter(e=>e.time>ctx.now);
    const next=offset+10<events.length?page+1:!term&&batch<first.pages?batch*5+1:null;
    const lines=list.map(e=>{
      const id=e.id.split(':').pop();
      seen.set(id,e.page,ctx.now);
      return id+' · '+e.teams+'\n'+stamp(e.time)+' WAT · '+e.league;
    });
    return ['*Football · page '+page+'*'+(term?' · first 150 fixtures':''),
      ...(lines.length?lines:['No upcoming matches on this page.']),
      ...(next?['Next  '+p+'sbmatches '+(term?term+' ':'')+'page '+next]:[]),
      ...(list.length?[markets,'Example  '+p+'sbbook '+list[0].id.split(':').pop()+':X']:[])].join('\n\n');
  },['sportymatches']);
  async function resolve(ctx,spec,fresh=false){
    if(spec.code){
      const slip=await lookup(ctx.fetcher,spec.code,ctx.now);
      if(slip.expired||slip.missing)inputError('This code has expired or has missing selections. No new code created.');
      if(!spec.rows)return slip.legs;
      return spec.rows.map(n=>slip.legs[n-1]||inputError('No row '+n+' on that slip.'));
    }
    const batches=[...new Set(spec.picks.map(x=>x.page))];
    if(batches.length>3)inputError('Use matches from up to three fixture batches per slip.');
    const data=await Promise.all(batches.map(n=>load(ctx,n,fresh)));
    const events=data.flatMap(r=>r.events);
    return spec.picks.map(({id,key})=>{
      const event=events.find(e=>e.id==='sr:match:'+id);
      if(!event)inputError('Match '+id+' is no longer listed. Refresh the match list.');
      return pick(event,key);
    });
  }
  async function preview(ctx,p,spec,analysis){
    const legs=await resolve(ctx,spec,!!analysis);
    verify(legs,ctx.now);
    if(analysis)compare(analysis.legs,legs);
    const token=randomBytes(4).toString('hex');
    drafts.set(ctx.chat,{token,spec,legs},ctx.now);
    return ['*Preview · '+legs.length+(legs.length===1?' pick*':' picks*'),
      ...(analysis?['Sammie-AI · '+analysis.checked+' fixtures reviewed\n'+analysis.source+' · SportyBet NG prices\nNo lineups or injury data. Outcomes are uncertain.']:[]),
      ...legs.map((leg,i)=>row(leg,i)+(analysis?'\n'+analysis.notes[i]:'')),
      'To request a share code from SportyBet within 2 minutes, send',
      p+'sbbook confirm '+token,'Cancel with '+p+'sbbook cancel',footer].join('\n\n');
  }
  command('aibook','Hugging Face match analysis and SportyBet preview · aibook 2 epl',async(ctx,p,args)=>{
    const request=parseRequest(args,p);
    if(!hfReady(ctx.config))inputError('Configure your Hugging Face AI first.');
    const start=Date.now();
    const first=await load(ctx,1,true);
    const events=[...first.events];
    for(let n=2;n<=Math.min(first.pages,3)&&eligible(events,request,ctx.now).length<6;n++){
      events.push(...(await load(ctx,n)).events);
    }
    if(!eligible(events,request,ctx.now).length)return 'No supported upcoming games in this sample. Try '+p+'aibook without a league filter.';
    const analysis=await analyzeGames(ctx,events,request);
    const current={...ctx,now:ctx.now+Math.max(0,Date.now()-start)};
    return preview(current,p,{picks:analysis.picks},analysis);
  },['sportyai','sbai'],ctx=>personal(ctx)&&hfReady(ctx.config));
  command('sbbook','Preview picks from sbmatches, then confirm to create a share code',async(ctx,p,args)=>{
    if(/^cancel$/i.test(args)){drafts.delete(ctx.chat);return 'Preview cleared.';}
    const m=/^confirm\s+([a-f0-9]{8})$/i.exec(args);
    if(m){
      const draft=drafts.get(ctx.chat,ctx.now);
      if(!draft||draft.token!==m[1].toLowerCase())return 'That preview expired or was replaced. Build another slip.';
      drafts.delete(ctx.chat);
      const started=Date.now();
      const current=await resolve(ctx,draft.spec,true);
      const checkedAt=ctx.now+Math.max(0,Date.now()-started);
      verify(current,checkedAt);
      compare(draft.legs,current);
      let slip;
      try{slip=await createShare(ctx.fetcher,current,checkedAt);}
      catch{return 'SportyBet did not confirm the complete slip. No verified code to show. No automatic retry or stake.';}
      return ['*SportyBet NG · '+slip.code+'*',codeLink(slip.code),
        'Confirmed '+slip.legs.length+' selections. Review prices on SportyBet.',footer].join('\n');
    }
    if(!args)return help(p);
    const picks=args.toLowerCase().split(/[\s,]+/).map(s=>{
      const match=/^(\d{1,14}):([a-z0-9.]{1,6})$/.exec(s);
      if(!match)inputError('Use '+p+'sbmatches first, then '+p+'sbbook ID:1 ID:X');
      const page=seen.get(match[1],ctx.now);
      if(!page)inputError('Refresh the IDs with '+p+'sbmatches (valid 10 minutes).');
      return {id:match[1],key:match[2],page};
    });
    if(picks.length>20)return 'Choose up to 20 matches.';
    return preview(ctx,p,{picks});
  },['bookslip','sportybook','bookcode']);
  command('sbrebook','Preview all or selected rows of an existing NG slip · sbrebook CODE 1,3',async(ctx,p,args)=>{
    const m=/^([a-z0-9]{6})(?:\s+(\d{1,3}(?:\s*,\s*\d{1,3}){0,19}))?$/i.exec(args);
    if(!m)return 'Use '+p+'sbrebook CODE or '+p+'sbrebook CODE 1,3';
    return preview(ctx,p,{code:m[1].toUpperCase(),rows:m[2]?.split(',').map(Number)});
  });
}
