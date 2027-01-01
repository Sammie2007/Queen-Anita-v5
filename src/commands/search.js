import { Readable } from 'node:stream';
import { collect } from '../services/media.js';
import { registerExplore } from './explore.js';
import { registerSports } from './sports.js';
import { publicJson, serviceUrl } from '../services/public-data.js';
const repoPattern=/^[A-Za-z0-9][A-Za-z0-9-]{0,38}\/(?!\.{1,2}$)[A-Za-z0-9_.-]{1,100}$/;
const line=(s,n=400)=>typeof s==='string'?s.replace(/[\p{Cc}\p{Cf}]/gu,' ').slice(0,n):'';
const query=ctx=>ctx.args.trim().slice(0,120);
export function registerSearch(add){
 registerSports(add);
 registerExplore(add);
 const a=(name,description,handler,opts={})=>add({name,description,handler,category:'Search',...opts});
 const get=(ctx,url)=>ctx.withAI(()=>publicJson(url,ctx.fetcher));
 const shortenHosts=new Set(['github.com','huggingface.co','en.wikipedia.org','www.wikipedia.org','www.npmjs.com','open-meteo.com','www.youtube.com','youtu.be']);
 const searchLinks={
   google:['Google','https://www.google.com/search?q='],
   ytsearch:['YouTube search','https://www.youtube.com/results?search_query='],
   pinterest:['Pinterest search','https://www.pinterest.com/search/pins/?q='],
   play:['Find music legally on YouTube','https://www.youtube.com/results?search_query='],
   spotify:['Spotify search','https://open.spotify.com/search/'],
   video:['Find videos on YouTube','https://www.youtube.com/results?search_query='],
   lyrics:['Find official lyrics or licensed lyrics pages','https://www.google.com/search?q=']
 };
 for(const [name,[label,base]] of Object.entries(searchLinks))a(name,label+' (link, not a download)',ctx=>ctx.reply(query(ctx)?label+':\n'+base+encodeURIComponent(query(ctx)+(name==='lyrics'?' official lyrics':'')):'Enter a search term.'));
 for(const [name,[label,base]] of Object.entries({scloudstalk:['Public SoundCloud profile','https://soundcloud.com/'],pinstalk:['Public Pinterest profile','https://www.pinterest.com/']})){
  a(name,label+' link (no scraping)',ctx=>ctx.reply(/^[a-zA-Z0-9_-]{1,50}$/.test(ctx.args)?label+': '+base+encodeURIComponent(ctx.args):'Enter a public username.'));
 }
 a('robloxstalk','Find a public Roblox username using Roblox search',ctx=>ctx.reply(query(ctx)?'Roblox public user search:\nhttps://www.roblox.com/search/users?keyword='+encodeURIComponent(query(ctx)):'Enter a username.'));
 a('shorturl','Shorten a confirmed public link from a trusted domain (is.gd)',async ctx=>{
  if(ctx.group||!ctx.owner)return ctx.reply('Use this in an owner direct chat.');
  const input=/^yes\s*\|\s*(https:\/\/[^\s]{1,500})$/u.exec(ctx.args)?.[1];
  let u;try{u=new URL(input);}catch{return ctx.reply('Use shorturl yes | HTTPS link (public, no query or login details).');}
  if(!shortenHosts.has(u.hostname)||u.protocol!=='https:'||u.username||u.password||u.port||u.search||u.hash)return ctx.reply('Only trusted public domains without query strings or credentials are supported.');
  const out=await get(ctx,serviceUrl('https://is.gd/create.php',{format:'json',url:u.href}));
  if(!/^https:\/\/is\.gd\/[A-Za-z0-9]+$/.test(out?.shorturl||''))return ctx.reply('Shortening service rejected the link.');
  return ctx.reply('Public short link: '+out.shorturl+'\nOriginal: '+u.href);
 },{role:'owner'});
 a('juiceinfo','Find Juice WRLD track information and official listening options',async ctx=>{
  const term=query(ctx);
  if(!term)return ctx.reply('Use '+ctx.config.prefix+'juiceinfo song title.');
  const url=serviceUrl('https://juicewrldapi.com/juicewrld/songs/',{search:term,category:'released',page_size:'3'});
  let data;
  try{
   data=await ctx.withAI(async()=>{
    const response=await (ctx.fetcher||fetch)(url,{redirect:'error',signal:AbortSignal.timeout(12000),headers:{accept:'application/json','user-agent':'Sammie-MD/1.0 (personal bot)'}});
    if(!response.ok||!response.body)throw Error('Catalogue unavailable.');
    return JSON.parse((await collect(Readable.fromWeb(response.body),512000,12000)).toString('utf8'));
   });
  }catch{return ctx.reply('Juice WRLD catalogue is temporarily unavailable. Try again later.');}
  const results=Array.isArray(data?.results)?data.results.filter(v=>v?.category==='released'&&typeof v.name==='string'&&v.name.trim()).slice(0,3):[];
  if(!results.length)return ctx.reply('No matching released songs found.');
  return ctx.reply(results.map(v=>{
   const title=line(v.name,120),artist=line(v.credited_artists,120)||'Juice WRLD';
   return [title+' — '+artist, v.length?'Duration: '+line(v.length,30):'',v.era?.name?'Era: '+line(v.era.name,100):'', 'Spotify search: https://open.spotify.com/search/'+encodeURIComponent(title+' Juice WRLD')].filter(Boolean).join('\n');
  }).join('\n\n')+'\n\nSource: Juice WRLD API • Track information only.');
 });
 a('github','Public GitHub repository information',async ctx=>{
  if(!repoPattern.test(ctx.args))return ctx.reply('Use github owner/repository.');
  const x=await get(ctx,'https://api.github.com/repos/'+ctx.args);
  return ctx.reply(x?['Repository: '+line(x.full_name),'Description: '+line(x.description),'Stars: '+Number(x.stargazers_count||0),'Forks: '+Number(x.forks_count||0),'Language: '+line(x.language||'Unknown'),'https://github.com/'+ctx.args].join('\n'):'Public repository not found.');
 });
 a('gitclone','Show a safe public GitHub clone command (does not execute)',ctx=>ctx.reply(repoPattern.test(ctx.args)?'git clone https://github.com/'+ctx.args+'.git\nReview the source before running it.':'Use gitclone owner/repository.'),{role:'owner'});
 a('npm','Look up a public npm package',async ctx=>{
  if(!/^(?:@[a-z0-9._-]+\/)?[a-z0-9._-]{1,100}$/.test(ctx.args))return ctx.reply('Enter an npm package name.');
  const x=await get(ctx,'https://registry.npmjs.org/'+encodeURIComponent(ctx.args)+'/latest');
  return ctx.reply(x?['Package: '+line(x.name),'Version: '+line(x.version),'Description: '+line(x.description),'https://www.npmjs.com/package/'+encodeURIComponent(ctx.args)].join('\n'):'Package not found.');
 });
 a('weather','Current modelled weather by city (Open-Meteo)',async ctx=>{
  if(!query(ctx))return ctx.reply('Use weather Lagos.');
  const places=await get(ctx,serviceUrl('https://geocoding-api.open-meteo.com/v1/search',{name:query(ctx),count:'1',language:'en',format:'json'}));
  const p=places?.results?.[0];if(!p||!Number.isFinite(p.latitude)||!Number.isFinite(p.longitude))return ctx.reply('City not found. Try a specific city and country.');
  const w=await get(ctx,serviceUrl('https://api.open-meteo.com/v1/forecast',{latitude:String(p.latitude),longitude:String(p.longitude),current:'temperature_2m,relative_humidity_2m,apparent_temperature,wind_speed_10m',timezone:'auto'}));
  const c=w?.current;if(!c)return ctx.reply('Weather unavailable.');
  return ctx.reply([line(p.name)+', '+line(p.country),'Temperature: '+c.temperature_2m+' °C','Feels like: '+c.apparent_temperature+' °C','Humidity: '+c.relative_humidity_2m+'%','Wind: '+c.wind_speed_10m+' km/h','Model time: '+line(c.time),'Source: Open-Meteo'].join('\n'));
 });
 a('wiki','Wikipedia introduction and source link',async ctx=>{
  if(!query(ctx))return ctx.reply('Enter a Wikipedia article title.');
  const x=await get(ctx,serviceUrl('https://en.wikipedia.org/w/api.php',{action:'query',format:'json',prop:'extracts',exintro:'1',explaintext:'1',redirects:'1',titles:query(ctx)}));
  const page=Object.values(x?.query?.pages||{})[0];
  return ctx.reply(page?.extract?line(page.title)+'\n'+line(page.extract,1000)+'\nSource: https://en.wikipedia.org/wiki/'+encodeURIComponent(page.title.replaceAll(' ','_')):'No article found.');
 });
 a('define','English dictionary definition',async ctx=>{
  if(!/^[a-zA-Z-]{1,50}$/.test(ctx.args))return ctx.reply('Enter one English word.');
  const x=await get(ctx,'https://api.dictionaryapi.dev/api/v2/entries/en/'+encodeURIComponent(ctx.args));
  const m=x?.[0]?.meanings?.[0];return ctx.reply(m?ctx.args+' ('+line(m.partOfSpeech)+'): '+line(m.definitions?.[0]?.definition,600)+'\nSource: dictionaryapi.dev':'Definition not found.');
 });
 a('anime','Anime title search (Jikan)',async ctx=>{
  if(!query(ctx))return ctx.reply('Enter an anime title.');
  const x=await get(ctx,serviceUrl('https://api.jikan.moe/v4/anime',{q:query(ctx),limit:'3',sfw:'true'}));
  return ctx.reply(x?.data?.length?x.data.slice(0,3).map(v=>line(v.title)+' — '+(v.year||'Year unavailable')+'\nhttps://myanimelist.net/anime/'+Number(v.mal_id)).join('\n\n'):'No results.');
 });
 a('technews','Recent Hacker News stories',async ctx=>{
  const x=await get(ctx,serviceUrl('https://hn.algolia.com/api/v1/search_by_date',{tags:'story',hitsPerPage:'4',query:query(ctx)}));
  return ctx.reply(x?.hits?.length?x.hits.slice(0,4).map(v=>line(v.title||v.story_title)+'\nhttps://news.ycombinator.com/item?id='+encodeURIComponent(v.objectID)).join('\n\n'):'No stories found.');
 });
}
