import { publicJson,serviceUrl } from '../services/public-data.js';
const clean=(v,n=100)=>String(v??'').replace(/[\p{Cc}\p{Cf}]/gu,' ').replace(/\s+/g,' ').trim().slice(0,n);
const list=(arr,format)=>arr?.slice(0,3).map(format).filter(Boolean).join('\n\n')||'No matches found.';
const classLink=(link,host)=>{try{const u=new URL(link);if(u.protocol==='https:'&&u.hostname===host&&!u.username&&!u.password&&!u.port)return u.href.slice(0,350);}catch{}return '';};
const gitRepo=/^[a-z0-9][a-z0-9-]{0,38}\/(?!\.{1,2}$)[\w.-]{1,100}$/i;
export function registerExplore(add){
  function api(name,description,example,run,aliases=[]){
    add({name,description,category:'Explore',aliases,handler:async ctx=>{
      const q=clean(ctx.args,120);
      const usage='Try '+ctx.config.prefix+name+(example?' '+example:'');
      if(!q&&example)return ctx.reply(usage);
      const get=(url,params)=>publicJson(params?serviceUrl(url,params):url,ctx.fetcher);
      let reply;
      try{reply=await ctx.withAI(()=>run(q,get,ctx,usage));}
      catch{reply='The '+name+' service is busy or unavailable. Try again shortly.';}
      return ctx.reply(reply||'No matches found.');
    }});
  }
  api('movie','Find films by title on Wikidata','Inception',async(q,get)=>{
    const d=await get('https://www.wikidata.org/w/api.php',{action:'wbsearchentities',search:q,language:'en',format:'json',limit:6});
    const items=d?.search?.filter(x=>/^Q\d+$/.test(x.id)&&/\b(film|movie|documentary)\b/i.test(x.description));
    return items?.length?list(items,x=>'*'+clean(x.label)+'*\n'+clean(x.description,160)+'\nhttps://www.wikidata.org/wiki/'+x.id):
      'No film match on Wikidata.\nhttps://www.imdb.com/find/?q='+encodeURIComponent(q);
  });
  api('series','Show details, genres and rating from TVmaze','Naruto',async(q,get)=>{
    const x=await get('https://api.tvmaze.com/singlesearch/shows',{q});
    if(!x?.name)return;
    return ['*'+clean(x.name)+'*',clean(x.premiered?.slice(0,4))+'  ·  '+clean(x.status),clean(x.genres?.join(' / ')),x.rating?.average?'TVmaze  '+x.rating.average+'/10':'TVmaze',classLink(x.url,'www.tvmaze.com')].filter(Boolean).join('\n');
  },['tvshow']);
  for(const [name,media,entity,eg] of [['song','music','song','Burna Boy'],['album','music','album','Burna Boy'],['podcast','podcast','podcast','history']]){
    api(name,'Find '+name+' titles and official Apple links',eg,async(q,get)=>{
      const res=await get('https://itunes.apple.com/search',{term:q,media,entity,limit:3,explicit:'No'});
      return list(res?.results,x=>['*'+clean(x.trackName||x.collectionName)+'*',clean(x.artistName),
        classLink(x.trackViewUrl||x.collectionViewUrl,media==='podcast'?'podcasts.apple.com':'music.apple.com')].filter(Boolean).join('\n'));
    });
  }
  api('book','Find authors and publication years on Open Library','Things Fall Apart',async(q,get)=>{
    const d=await get('https://openlibrary.org/search.json',{q,fields:'title,author_name,first_publish_year,key',limit:3});
    return list(d?.docs?.filter(x=>/^\/works\/OL\d+W$/.test(x.key)),x=>'*'+clean(x.title)+'*\n'+clean(x.author_name?.join(', ')||'Unknown author')+' · '+clean(x.first_publish_year||'n.d.')+'\nhttps://openlibrary.org'+x.key);
  },['books']);
  api('classics','Search Project Gutenberg via Gutendex','Pride',async(q,get)=>{
    const d=await get('https://gutendex.com/books/',{search:q});
    return list(d?.results?.filter(x=>Number.isInteger(x.id)),x=>'*'+clean(x.title)+'*\n'+clean(x.authors?.[0]?.name)+'\nhttps://www.gutenberg.org/ebooks/'+x.id);
  });
  api('fx','Convert currencies · 100 USD NGN','100 USD NGN',async(q,get,ctx,usage)=>{
    const m=/^(?:(\d{1,12}(?:\.\d{1,6})?) )?([a-z]{3}) (?:to )?([a-z]{3})$/i.exec(q);
    if(!m)return usage;
    const [,amount='1',from,to]=m.map(x=>x?.toUpperCase());
    const d=await get('https://api.frankfurter.dev/v2/rate/'+from+'/'+to);
    if(d?.base!==from||d?.quote!==to||!Number.isFinite(d.rate)||d.rate<=0)return 'Rate unavailable for this pair.';
    const fmt=n=>Number(n).toLocaleString('en-US',{maximumSignificantDigits:9});
    return fmt(amount)+' '+from+' = '+fmt(Number(amount)*d.rate)+' '+to+'\nFrankfurter · '+clean(d.date)+' · reference rate';
  },['currency','convert']);
  api('holidays','Public holidays by country code · NG 2026','',async(q,get,ctx)=>{
    const m=/^([A-Z]{2})(?: (20\d\d))?$/.exec(q.toUpperCase()||'NG');
    if(!m)return 'Try '+ctx.config.prefix+'holidays NG 2026';
    const year=m[2]||new Intl.DateTimeFormat('en',{year:'numeric',timeZone:ctx.config.timeZone}).format(ctx.now);
    const d=await get('https://date.nager.at/api/v3/PublicHolidays/'+year+'/'+m[1]);
    return d?.length?['*'+m[1]+' · '+year+'*',...d.slice(0,32).map(x=>clean(x.date)+'  '+clean(x.name,60)),'Nager.Date'].join('\n'):'No holiday calendar for this country.';
  });
  api('capital','Look up a country’s capital','Nigeria',async(q,get)=>{
    const d=await get('https://countriesnow.space/api/v0.1/countries/capital/q',{country:q});
    return d?.data?.capital?clean(d.data.name)+'  ·  '+clean(d.data.capital)+'\nCountriesNow':null;
  });
  for(const [name,rel] of [['synonyms','rel_syn'],['rhymes','rel_rhy'],['antonyms','rel_ant']]){
    api(name,'Find English '+name+' via Datamuse','good',async(q,get)=>{
      const d=await get('https://api.datamuse.com/words',{[rel]:q,max:8});
      return d?.length?d.map(x=>clean(x.word,50)).join(' · ')+'\nDatamuse':null;
    });
  }
  for(const name of ['forecast','air']){
    api(name,name==='forecast'?'Three-day forecast for a city':'Air quality and fine particles by city','Lagos',async(q,get)=>{
      const places=await get('https://geocoding-api.open-meteo.com/v1/search',{name:q,count:'1',language:'en',format:'json'});
      const a=places?.results?.[0];
      if(!Number.isFinite(a?.latitude)||!Number.isFinite(a?.longitude))return 'City not found.';
      const coords={latitude:a.latitude,longitude:a.longitude};
      const city='*'+clean(a.name)+', '+clean(a.country)+'*';
      if(name==='air'){
        const d=await get('https://air-quality-api.open-meteo.com/v1/air-quality',{...coords,current:'us_aqi,pm2_5',timezone:'auto'});
        const c=d?.current;
        if(!Number.isFinite(c?.us_aqi))return 'Air quality unavailable here.';
        return [city,'US AQI  '+c.us_aqi,...(Number.isFinite(c.pm2_5)?['PM2.5  '+c.pm2_5+' µg/m³']:[]),clean(c.time).replace('T',' '),'CAMS · Open-Meteo'].join('\n');
      }
      const d=(await get('https://api.open-meteo.com/v1/forecast',{...coords,daily:'temperature_2m_max,temperature_2m_min,precipitation_probability_max',timezone:'auto',forecast_days:3}))?.daily;
      return d?.time?.length?[city,...d.time.slice(0,3).map((t,i)=>t+'\n'+d.temperature_2m_min[i]+'–'+d.temperature_2m_max[i]+' °C'+(d.precipitation_probability_max[i]!=null?'  ·  '+d.precipitation_probability_max[i]+'% rain':'')),'Open-Meteo'].join('\n'):'Forecast unavailable.';
    });
  }
  api('recipe','Find a dish and its ingredients','rice',async(q,get)=>{
    const d=(await get('https://www.themealdb.com/api/json/v1/1/search.php',{s:q}))?.meals?.[0];
    if(!d?.strMeal||!/^\d+$/.test(d.idMeal))return;
    const ingredients=Array.from({length:20},(_,i)=>clean(d['strIngredient'+(i+1)],40)).filter(Boolean);
    return ['*'+clean(d.strMeal)+'*',ingredients.join(', '),'https://www.themealdb.com/meal/'+d.idMeal].join('\n');
  });
  api('pokemon','Look up type, height, weight and abilities','Pikachu',async(q,get,ctx,usage)=>{
    if(!/^[a-z0-9-]{1,40}$/i.test(q))return usage;
    const d=await get('https://pokeapi.co/api/v2/pokemon/'+q.toLowerCase());
    if(!d?.name)return;
    return ['*#'+d.id+' '+clean(d.name)+'*',d.types.map(x=>clean(x.type.name)).join(' / '),d.height/10+' m  ·  '+d.weight/10+' kg',d.abilities.map(x=>clean(x.ability.name)).join(', '),'PokéAPI'].join('\n');
  });
  api('repos','Search public GitHub repositories','weather',async(q,get)=>{
    const d=await get('https://api.github.com/search/repositories',{q,per_page:3});
    return list(d?.items?.filter(x=>gitRepo.test(x.full_name)),x=>'*'+clean(x.full_name)+'*  ·  ★ '+Number(x.stargazers_count)+'\n'+clean(x.description,120)+'\nhttps://github.com/'+x.full_name);
  });
  api('release','Latest GitHub release for owner/repo','open-meteo/open-meteo',async(q,get,ctx,usage)=>{
    if(!gitRepo.test(q))return usage;
    const d=await get('https://api.github.com/repos/'+q+'/releases/latest');
    return d?.tag_name?['*'+clean(q)+'*',clean(d.tag_name)+'  ·  '+clean(d.published_at,10),classLink(d.html_url,'github.com')].join('\n'):'No published release found.';
  });
  api('packages','Search npm packages','baileys',async(q,get)=>{
    const d=await get('https://registry.npmjs.org/-/v1/search',{text:q,size:3});
    return list(d?.objects,x=>'*'+clean(x.package.name)+'*  ·  '+clean(x.package.version)+'\n'+clean(x.package.description,130)+'\nhttps://www.npmjs.com/package/'+encodeURIComponent(x.package.name));
  });
}
