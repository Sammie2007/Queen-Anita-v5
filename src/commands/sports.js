import { publicJson,serviceUrl } from '../services/public-data.js';
import { boundedCache } from '../services/limits.js';
const root='https://site.api.espn.com/apis/';
const leagues=new Map(Object.entries({
  all:['soccer/all','Football'],epl:['soccer/eng.1','Premier League'],laliga:['soccer/esp.1','La Liga'],
  ucl:['soccer/uefa.champions','Champions League'],seriea:['soccer/ita.1','Serie A'],
  bundesliga:['soccer/ger.1','Bundesliga'],ligue1:['soccer/fra.1','Ligue 1'],
  npfl:['soccer/nga.1','NPFL'],mls:['soccer/usa.1','MLS'],uel:['soccer/uefa.europa','Europa League'],
  nba:['basketball/nba','NBA'],nfl:['football/nfl','NFL'],nhl:['hockey/nhl','NHL'],mlb:['baseball/mlb','MLB']
}));
const clean=(v,n=55)=>String(v??'').replace(/[\p{Cc}\p{Cf}]/gu,' ').trim().slice(0,n);
const time=(value,zone)=>new Intl.DateTimeFormat('en-GB',{timeZone:zone,hour:'2-digit',minute:'2-digit',hourCycle:'h23'}).format(value);
function dateKey(ms,zone,offset=0){
  const d=new Intl.DateTimeFormat('sv-SE',{timeZone:zone,dateStyle:'short'}).format(ms);
  return new Date(Date.parse(d+'T00:00:00Z')+offset*86400000).toISOString().slice(0,10);
}
const cacheByClient=new WeakMap();
async function get(ctx,url){
  if(!cacheByClient.has(ctx.fetcher))cacheByClient.set(ctx.fetcher,boundedCache(48,30000));
  const cache=cacheByClient.get(ctx.fetcher);
  const hit=cache.get(url);
  if(hit)return hit;
  const data=await publicJson(url,ctx.fetcher);
  if(data)cache.set(url,data);
  return data;
}
function fixture(e,zone,key){
  const sides=e?.competitions?.[0]?.competitors;
  if(!Array.isArray(sides)||sides.length!==2||!Number.isFinite(Date.parse(e.date)))return null;
  const home=sides.find(x=>x.homeAway==='home')||sides[0];
  const away=sides.find(x=>x!==home);
  const name=c=>clean(c?.team?.shortDisplayName||c?.team?.displayName||c?.team?.abbreviation,32);
  if(!name(home)||!name(away))return null;
  const type=e.status?.type||{},live=type.state==='in',done=type.state==='post';
  const date=Date.parse(e.date);
  const local=dateKey(date,zone);
  const scheduled=type.name==='STATUS_SCHEDULED'||(!type.name&&type.state==='pre');
  const score=c=>/^\d{1,3}$/.test(String(c.score));
  const scored=(live||done)&&score(home)&&score(away)&&!/POSTPON|CANCEL|ABANDON/i.test(type.name);
  const stamp=scheduled?(local!==key?local.slice(5)+' ':'')+time(date,zone):
    (live?'LIVE ':'')+clean(type.shortDetail||type.description||(live?e.status.displayClock:'Result'),25);
  return {live,done,date,teams:[home,away].map(c=>[name(c),c.team.displayName,c.team.abbreviation].join(' ')).join(' ').toLowerCase(),
    label:stamp+'  ·  '+name(home)+(scored?' '+home.score+'–'+away.score+' ':' vs ')+name(away)};
}
export function registerSports(add){
  const command=(name,description,run,aliases=[])=>add({name,category:'Sports',description,aliases,handler:async ctx=>{
    let message;
    try{message=await ctx.withAI(()=>run(ctx));}
    catch{message='Scores unavailable right now. Try again shortly.\nhttps://www.espn.com/soccer/scoreboard';}
    return ctx.reply(message);
  }});
  const guide=ctx=>['*Sports codes*',...Array.from(leagues,([code,[,name]])=>code+'  ·  '+name),'',ctx.config.prefix+'livesports epl',ctx.config.prefix+'fixtures ucl tomorrow'].join('\n');
  command('leagues','See available sports and league codes',guide);
  const board=(mode)=>async ctx=>{
    const p=ctx.config.prefix,zone=ctx.config.timeZone;
    const parts=ctx.args.trim().toLowerCase().split(/\s+/).filter(Boolean);
    let page=1;
    if(parts.at(-2)==='page'&&/^\d{1,3}$/.test(parts.at(-1))){
      page=Number(parts.pop());parts.pop();
    }
    const code=leagues.has(parts[0])?parts.shift():'all';
    const [path,title]=leagues.get(code);
    const dates=new Map([['yesterday',-1],['today',0],['tomorrow',1]]);
    let day=mode==='results'?-1:0;
    const idx=parts.findIndex(t=>dates.has(t)||/^\d{4}-\d\d-\d\d$/.test(t));
    if(idx>=0){const [arg]=parts.splice(idx,1);day=dates.get(arg)??arg;}
    const key=typeof day==='number'?dateKey(ctx.now,zone,day):day;
    if(!Number.isFinite(Date.parse(key))||new Date(key).toISOString().slice(0,10)!==key)return 'Use a real date in YYYY-MM-DD format.';
    const filter=clean(parts.join(' '),55);
    const url=serviceUrl(root+'site/v2/sports/'+path+'/scoreboard',{dates:key.replaceAll('-','')});
    const data=await get(ctx,url);
    if(!Array.isArray(data?.events))throw Error('No scoreboard');
    const matches=data.events.map(e=>fixture(e,zone,key)).filter(Boolean)
      .filter(m=>(!filter||m.teams.includes(filter))&&(mode==='results'?m.done:mode==='fixtures'?!m.done&&!m.live:true));
    const rank=m=>m.live?0:m.done?2:1;
    matches.sort((a,b)=>rank(a)-rank(b)||a.date-b.date);
    const heading='*'+title+'*  ·  '+key;
    if(!matches.length)return [heading,filter?'No matching games on this board.':'No '+(mode==='results'?'results':mode==='fixtures'?'upcoming fixtures':'games')+' listed for this date.',
      'Try '+p+'livesports epl or '+p+'leagues.','ESPN'].join('\n');
    const count=matches.filter(m=>m.live).length;
    const total=Math.ceil(matches.length/12);
    const action={scores:'livesports',fixtures:'fixtures',results:'results'}[mode];
    const next=[p+action,code,key,filter,'page'].filter(Boolean).join(' ');
    if(page<1||page>total)return 'Choose page 1–'+total+'.\n'+next+' 1';
    return [heading,(mode==='scores'?count+' live  ·  ':'')+zone,'',...matches.slice((page-1)*12,page*12).map(m=>m.label),
      ...(total>1?['','Page '+page+'/'+total]:[]),...(page<total?['Next  '+next+' '+(page+1)]:[]),'','ESPN  ·  '+p+'leagues'].join('\n');
  };
  command('livesports','Live scores and games today · try epl, nba or a team',board('scores'),['scores','livescore']);
  command('fixtures','Upcoming games · epl tomorrow or ucl YYYY-MM-DD',board('fixtures'));
  command('results','Final scores · defaults to yesterday, try epl today',board('results'));
  command('table','League points and matches played · epl or laliga',async ctx=>{
    const code=ctx.args.toLowerCase().trim()||'epl';
    const path=leagues.get(code)?.[0];
    if(!path?.startsWith('soccer/')||code==='all')return 'Use '+ctx.config.prefix+'table epl or another football league.';
    const data=await get(ctx,root+'v2/sports/'+path+'/standings');
    const entries=data?.children?.length?data.children.flatMap(c=>c?.standings?.entries||[]):data?.standings?.entries;
    if(!entries?.length)return 'No table available for this competition.';
    const lines=entries.slice(0,36).map((entry,i)=>{
      const stat=k=>clean(entry.stats?.find(x=>x.name===k)?.displayValue??'–',5);
      return (i+1)+'. '+clean(entry.team?.shortDisplayName||entry.team?.displayName,32)+'  ·  '+stat('points')+' pts / '+stat('gamesPlayed')+' played';
    });
    return ['*'+clean(data.name||leagues.get(code)[1])+'*',...lines,'','ESPN'].join('\n');
  },['standings']);
  command('sportsnews','Headlines from ESPN · try epl or nba',async ctx=>{
    const league=leagues.get(ctx.args.trim().toLowerCase()||'epl');
    if(!league)return guide(ctx);
    const r=await get(ctx,root+'site/v2/sports/'+league[0]+'/news?limit=4');
    const list=r?.articles?.filter(a=>a?.headline&&/^https:\/\/(?:www\.)?espn\.com\//.test(a.links?.web?.href)).slice(0,4);
    return list?.length?['*'+league[1]+' · ESPN*',...list.map(a=>clean(a.headline,130)+'\n'+clean(a.links.web.href,350))].join('\n\n'):'No headlines available.';
  });
}
