import { Readable } from 'node:stream';
import { collect, detect } from './media.js';
// Each route is supplied by the operator, never inferred from its name or a chat message.
export const textModels=Object.freeze(['nova','anonymous','gpt','chatgpt','gpt5','gemini','gemma','deepseek','claude','grok','llama','qwen','kimi','blackbox']);
export const imageModels=Object.freeze(['seart','wai','pony','hulapale','hassaku','epicrealism','yayoi','semianime','seaflux','bra','waiponyxl','dreamshaper','reanimated','zimage','novaiimg','majicmix','simpleanime','gr3in1','seartfilm','dreamxl','cyberreal','animeartist','juggernaut','counterfeit','sonolite','grniji','meinaunreal','ultrapro','hyphoria','oneobsession','sonovision','staranime','realvision','perfectxl','seaultra','aiporuru','searealism','novafurry','nanobanana','gptimg','flux']);
export function readRoutes(env,name,allowed){
 const data=env[name];if(!data)return Object.freeze({});
 if(data.length>30000)throw Error(name+' is too long.');
 let value;try{value=JSON.parse(data);}catch{throw Error(name+' must be JSON.');}
 if(!value||typeof value!=='object'||Array.isArray(value))throw Error(name+' must be a JSON object.');
 const result=Object.create(null);
 for(const [command,route] of Object.entries(value)){
  if(!allowed.includes(command)||!route||typeof route!=='object'||Array.isArray(route))throw Error(name+' contains an unsupported route.');
  let u;try{u=new URL(route.endpoint);}catch{throw Error('Invalid endpoint for '+command);}
  if(u.protocol!=='https:'||u.username||u.password||u.hash||u.search||u.port)throw Error('Use a clean HTTPS endpoint for '+command);
  if(typeof route.model!=='string'||!route.model.trim()||route.model.length>200||typeof route.keyEnv!=='string'||!/^[_A-Z][_A-Z0-9]{0,63}$/.test(route.keyEnv))throw Error('Invalid model or key environment name for '+command);
  const key=env[route.keyEnv]||'';
  result[command]=Object.freeze({endpoint:u.href,model:route.model,key});
 }
 return Object.freeze(result);
}
export function textRoute(config,name){
 const route=config.aiRoutes?.[name];
 if(route?.key)return {...config,aiEndpoint:route.endpoint,aiKey:route.key,aiModel:route.model,aiProvider:'openai'};
 // Only offer built-in aliases when the configured model ID identifies that family.
 const family={gemma:/gemma/i,qwen:/qwen/i,llama:/llama/i,deepseek:/deepseek/i,gemini:/gemini/i,claude:/claude/i,grok:/grok/i,kimi:/kimi/i,gpt:/\bgpt[-_]/i,chatgpt:/\b(?:chatgpt|gpt)[-_]/i,gpt5:/\bgpt[-_]?5(?:[-_.]|$)/i}[name];
 return family?.test(config.aiModel||'')&&config.aiKey&&config.aiEndpoint?config:null;
}
export function imageRoute(config,name){const route=config.imageRoutes?.[name];return route?.key?route:null;}
export async function generateImage(route,prompt,config,fetcher=fetch){
 if(!route?.key||!prompt.trim()||prompt.length>1000)throw Error('Image model not configured or invalid prompt.');
 const response=await fetcher(route.endpoint,{method:'POST',redirect:'error',signal:AbortSignal.timeout(90000),headers:{'content-type':'application/json',authorization:'Bearer '+route.key},body:JSON.stringify({model:route.model,prompt,n:1,response_format:'b64_json'})});
 if(!response.ok||!response.body)throw Error('Image service unavailable; check quota and provider.');
 const data=JSON.parse((await collect(Readable.fromWeb(response.body),Math.ceil(config.maxMedia*4/3)+32000,90000)).toString('utf8'));
 const encoded=data?.data?.[0]?.b64_json;
 if(typeof encoded!=='string'||encoded.length>Math.ceil(config.maxMedia*4/3)+4||!/^[A-Za-z0-9+/]+={0,2}$/.test(encoded))throw Error('Image provider did not return a supported inline image.');
 const image=Buffer.from(encoded,'base64');
 if(image.length>config.maxMedia||!['png','jpeg','webp'].includes(detect(image)))throw Error('Unsupported generated image.');
 return image;
}

export async function askVision(route,prompt,image,config,fetcher=fetch){
 if(!route?.key||!prompt.trim()||prompt.length>1000||image.length>config.maxMedia||detect(image)!=='png')throw Error('Invalid vision request.');
 const response=await fetcher(route.endpoint,{method:'POST',redirect:'error',signal:AbortSignal.timeout(90000),headers:{'content-type':'application/json',authorization:'Bearer '+route.key},body:JSON.stringify({model:route.model,messages:[{role:'user',content:[{type:'text',text:prompt},{type:'image_url',image_url:{url:'data:image/png;base64,'+image.toString('base64')}}]}],max_tokens:500})});
 if(!response.ok||!response.body)throw Error('Vision provider unavailable.');
 const result=JSON.parse((await collect(Readable.fromWeb(response.body),256000,90000)).toString('utf8'))?.choices?.[0]?.message?.content;
 if(typeof result!=='string'||!result.trim())throw Error('Invalid vision response.');
 return result.trim().slice(0,3500);
}
