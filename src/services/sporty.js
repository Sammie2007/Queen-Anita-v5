import { Readable } from 'node:stream';
import { collect } from './media.js';

const api='https://www.sportybet.com/api/ng/';
const share=api+'orders/share';
const sources=[
  ['SharpPunter','https://sharppunter.com/hot-on-x/sportybet',/\b([A-Z0-9]{6}) on SportyBet\b/gi],
  ['SureCodes24','https://surecodes24.com/?page=1',/\bSportyBet [\d]{1,2} [a-z]{3} \d{4}, .{1,15}? Active ([A-Z0-9]{6}) Copy\b/gi],
  ['SportPremi','https://sportpremi.com/bet-codes',/\bSportyBet (?:Code |: )([A-Z0-9]{6})\b/gi],
];
const validCode=s=>typeof s==='string'&&/^[A-Z0-9]{6}$/.test(s);
const clean=s=>String(s??'').replace(/[\p{Cc}\p{Cf}*_~\x60]/gu,' ').trim().slice(0,60);
export const codeLink=code=>'https://www.sportybet.com/ng/?shareCode='+code;
export class SlipError extends Error {}
function requireSlip(ok,message){if(!ok)throw new SlipError(message);}

async function request(fetcher,url,body){
  const json=url.startsWith(api);
  const headers={'user-agent':'Sammie-MD/1.0 (personal bot)',accept:json?'application/json':'text/html'};
  if(json)headers['Current-Country']='NG';
  if(body)headers['content-type']='application/json';
  const r=await fetcher(url,{headers,credentials:'omit',redirect:'error',signal:AbortSignal.timeout(9000),
    ...(body?{method:'POST',body:JSON.stringify(body)}:{})});
  if(!r.ok||!r.body)throw Error('Service unavailable');
  const text=(await collect(Readable.fromWeb(r.body),json?3000000:1000000,9000)).toString('utf8');
  if(!json)return text;
  const result=JSON.parse(text);
  if(Number(result.bizCode)!==10000||!result.data||result.isAvailable===false)throw Error('Unavailable');
  return result.data;
}

// Only public, static source URLs. Pasted or quoted links are never followed.
export function extractCodes(text){
  const input=String(text).slice(0,12000);
  const codes=new Set();
  for(const m of input.matchAll(/(?:[?&]shareCode=|\b(?:sporty(?:bet)?(?:\s+(?:ng|nigeria))?(?:\s+code)?|booking\s+code|code)\s*[:#=\-]?\s*)([a-z0-9]{6})\b/gi)){
    if(!/^(online|betting|coupon|sports|today|please|active|offers|select|submit|export|picker|system|number|shared|signup|follow|update|expiry|market)$/i.test(m[1]))codes.add(m[1].toUpperCase());
  }
  for(const word of input.split(/[\s,;]+/)){
    if(/^(?=.*[A-Z])(?=.*\d)[A-Z\d]{6}$/.test(word))codes.add(word);
  }
  if(validCode(input.trim().toUpperCase())&&/[a-z]/i.test(input))codes.add(input.trim().toUpperCase());
  return [...codes].filter(c=>/[A-Z]/.test(c)).slice(0,12);
}
export async function discover(fetcher){
  const feeds=await Promise.allSettled(sources.map(async ([source,url,re])=>{
    const html=await request(fetcher,url);
    const text=html.replace(/<(script|style)\b[^>]*>[\s\S]*?<\/\1>/gi,' ')
      .replace(/<[^>]{1,4096}>/g,' ').replace(/&nbsp;|&#160;|\s+/g,' ').replace(/ +/g,' ');
    return [...new Set(Array.from(text.matchAll(re),m=>m[1].toUpperCase()))].slice(0,8).map(code=>({source,code}));
  }));
  const lists=feeds.map(r=>r.value||[]),unique=new Map();
  for(let i=0;i<8;i++)for(const list of lists){
    const item=list[i];
    if(item&&!unique.has(item.code))unique.set(item.code,item);
  }
  return {items:[...unique.values()].slice(0,12),reachable:feeds.filter(r=>r.status==='fulfilled').length};
}
export function stamp(time){
  return new Intl.DateTimeFormat('en-GB',{timeZone:'Africa/Lagos',day:'2-digit',month:'short',hour:'2-digit',minute:'2-digit'}).format(time);
}
function eventInfo(e){
  return {id:e.eventId,teams:clean(e.homeTeamName)+' vs '+clean(e.awayTeamName),time:Number(e.estimateStartTime)};
}
function leg(e,m,o,now){
  const info=eventInfo(e);
  const selection={eventId:e.eventId,marketId:String(m.id),specifier:m.specifier||null,outcomeId:String(o.id)};
  const active=info.time>now&&Number.isSafeInteger(info.time)&&info.time<8640000000000000&&
    (!e.matchStatus||/^not start(?:ed)?$/i.test(e.matchStatus))&&
    (m.status===0||m.status==='0')&&[1,'1',true].includes(o.isActive)&&
    Number.isFinite(Number(o.odds))&&Number(o.odds)>1&&
    /^sr:match:\d+$/.test(e.eventId)&&/^\d+$/.test(selection.marketId)&&/^\d+$/.test(selection.outcomeId)&&
    (!selection.specifier||/^[\w=.|:+-]{1,140}$/.test(selection.specifier))&&!!e.homeTeamName&&!!e.awayTeamName;
  return {...info,selection,active,market:clean(m.desc||m.name||m.id),pick:clean(o.desc||o.name||o.id),odds:Number(o.odds)};
}
function parseSlip(data,now,code){
  const actual=String(data.shareCode||'').toUpperCase();
  requireSlip(validCode(actual)&&(!code||code===actual)&&Array.isArray(data.outcomes)&&data.outcomes.length>0,
    'SportyBet did not return a readable slip.');
  const legs=data.outcomes.map(e=>{
    requireSlip(e.markets?.length===1&&e.markets[0].outcomes?.length===1,'Unsupported slip type. Review it on SportyBet.');
    return leg(e,e.markets[0],e.markets[0].outcomes[0],now);
  });
  const missing=Array.isArray(data.unavailableOutcomes)?data.unavailableOutcomes.length:Number(!!data.unavailableOutcomes);
  const expired=Number(data.deadline)>0&&Number(data.deadline)<=now;
  return {code:actual,legs,missing,expired,ready:!expired&&!missing&&legs.every(x=>x.active)};
}
export async function lookup(fetcher,code,now){
  requireSlip(validCode(code),'Use a six-character SportyBet Nigeria code.');
  const data=await request(fetcher,share+'/'+code);
  return parseSlip(data,now,code);
}
export async function fixtures(fetcher,page,now){
  requireSlip(Number.isInteger(page)&&page>=1&&page<=20,'Use a fixture page from 1 to 20.');
  const query=new URLSearchParams({sportId:'sr:sport:1',marketId:'1,18,10,29',pageSize:'50',pageNum:String(page),todayGames:'false',timeline:'72'});
  const data=await request(fetcher,api+'factsCenter/pcUpcomingEvents?'+query);
  if(!Array.isArray(data.tournaments))throw Error('Fixture list unavailable');
  const events=data.tournaments.flatMap(t=>(t.events||[]).filter(e=>!e.banned).map(e=>({
    ...eventInfo(e),league:clean(t.name),country:clean(t.categoryName),page,
    home:clean(e.homeTeamName),away:clean(e.awayTeamName),
    options:(e.markets||[]).filter(m=>!m.banned).flatMap(m=>(m.outcomes||[]).filter(o=>!o.banned).map(o=>leg(e,m,o,now))).filter(l=>l.active)
  }))).filter(e=>e.options.length).sort((a,b)=>a.time-b.time);
  return {events,pages:Math.min(20,Math.max(1,Math.ceil(Number(data.totalNum||50)/50)))};
}
const markets={'1':['1','1'],x:['1','2'],'2':['1','3'],'1x':['10','9'],'12':['10','10'],x2:['10','11'],gg:['29','74'],ng:['29','76']};
export function pick(event,key){
  const total=/^([ou])([0-9](?:\.5)?)$/.exec(key);
  const [market,outcome,specifier=null]=total?['18',total[1]==='o'?'12':'13','total='+total[2]]:Object.hasOwn(markets,key)?markets[key]:[];
  const options=event.options.filter(({selection:s})=>s.marketId===market&&s.outcomeId===outcome&&s.specifier===specifier);
  requireSlip(options.length===1,'That selection is unavailable for '+event.teams+'. Use 1, X, 2, 1X, 12, X2, GG, NG, O2.5 or U2.5.');
  return options[0];
}
const identity=l=>JSON.stringify(l.selection);
export function verify(legs,now){
  requireSlip(legs.length>0&&legs.length<=20,'Choose 1–20 matches.');
  requireSlip(new Set(legs.map(l=>l.id)).size===legs.length,'Choose only one selection per match.');
  requireSlip(legs.every(l=>l.active&&l.time>now),'One or more picks are closed or have started. Rebuild the slip.');
}
export function compare(before,after,price=true){
  requireSlip(before.length===after.length&&before.every(a=>after.some(b=>identity(a)===identity(b)&&a.teams===b.teams&&a.time===b.time&&(!price||a.odds===b.odds))),
    'The selections, kickoff or prices changed. Start a new preview.');
}
export async function createShare(fetcher,legs,now){
  verify(legs,now);
  // No account, stake, order placement, or retries. Return only an exact match.
  const selections=legs.map(({selection:{eventId,marketId,specifier,outcomeId}})=>({eventId,marketId,specifier,outcomeId}));
  const data=await request(fetcher,share,{selections});
  const slip=data.outcomes?.length?parseSlip(data,now):await lookup(fetcher,String(data.shareCode||'').toUpperCase(),now);
  requireSlip(slip.ready&&!data.unavailableOutcomes?.length,'Incomplete slip.');
  compare(legs,slip.legs,false);
  return slip;
}
