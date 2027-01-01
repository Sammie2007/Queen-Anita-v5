import { Readable } from 'node:stream';
import { collect, detect } from './media.js';
const OPS=new Set(['generate','anime','removebg','upscale','transcribe','health']);
const MAX=4*1024*1024;
export function mediaSpaceConfig(env){
 const key=String(env.MEDIA_HF_TOKEN||'').trim();
 if(!key)return null;
 const u=new URL(env.MEDIA_HF_ENDPOINT||'https://jinwah-sammie-media.hf.space/gradio_api/call');
 if(u.protocol!=='https:'||!/^[-a-z0-9]+\.hf\.space$/i.test(u.hostname)||u.port||u.username||u.password||u.hash||u.search||u.pathname!=='/gradio_api/call')throw Error('MEDIA_HF_ENDPOINT must be the HTTPS Gradio API base of your own HF Space.');
 return Object.freeze({endpoint:u.href,key});
}
export async function callMediaSpace(route,op,args,fetcher=fetch){
 if(!route?.key||!OPS.has(op)||!Array.isArray(args)||args.length>2)throw Error('Media Space is not configured.');
 const endpoint=new URL(route.endpoint);
 if(endpoint.protocol!=='https:'||!/^[-a-z0-9]+\.hf\.space$/i.test(endpoint.hostname)||endpoint.pathname!=='/gradio_api/call'||endpoint.search||endpoint.hash||endpoint.username||endpoint.password||endpoint.port)throw Error('Invalid media endpoint.');
 if(args.some(a=>typeof a!=='string'||a.length>Math.ceil(MAX*4/3)+4))throw Error('Media input exceeds four MiB.');
 const target=endpoint.href+'/'+op,signal=AbortSignal.timeout(150000),auth={authorization:'Bearer '+route.key};
 const response=await fetcher(target,{method:'POST',redirect:'error',signal,headers:{...auth,'content-type':'application/json'},body:JSON.stringify({data:args})});
 if(!response.ok||!response.body)throw Error('Media Space unavailable. Check token, status and quota.');
 const {event_id}=JSON.parse((await collect(Readable.fromWeb(response.body),16000,150000)).toString('utf8'));
 if(typeof event_id!=='string'||!/^[A-Za-z0-9-]{1,100}$/.test(event_id))throw Error('Invalid Media Space job ID.');
 const output=await fetcher(target+'/'+event_id,{method:'GET',redirect:'error',signal,headers:{...auth,accept:'text/event-stream'}});
 if(!output.ok||!output.body)throw Error('Media Space response unavailable.');
 const result=(await collect(Readable.fromWeb(output.body),Math.ceil(MAX*4/3)+65536,150000)).toString('utf8');
 for(const block of result.split(/\r?\n\r?\n/)){
  const lines=block.split(/\r?\n/),event=lines.find(s=>s.startsWith('event:'))?.slice(6).trim();
  if(event==='error')throw Error('Media Space job failed. Check its status and quota.');
  if(event==='complete'){
   const data=JSON.parse(lines.filter(s=>s.startsWith('data:')).map(s=>s.slice(5).trimStart()).join('\n'));
   if(!Array.isArray(data)||typeof data[0]!=='string'||!data[0].trim())throw Error('Media Space returned no output.');
   return data[0];
  }
 }
 throw Error('Media Space job did not finish.');
}
export async function spaceImage(route,op,args,config,fetcher){
 const raw=await callMediaSpace(route,op,args,fetcher);
 if(raw.length>Math.ceil(MAX*4/3)+4||raw.length%4!==0||!/^[A-Za-z0-9+/]+={0,2}$/.test(raw))throw Error('Invalid media output.');
 const buf=Buffer.from(raw,'base64');if(buf.length>Math.min(MAX,config.maxMedia)||detect(buf)!=='png')throw Error('Invalid PNG output.');
 return buf;
}
