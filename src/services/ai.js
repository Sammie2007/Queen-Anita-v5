import { collect } from './media.js';
import { Readable } from 'node:stream';

async function readBody(response,limit,timeout){
  if(!response.ok||!response.body)throw Error('AI provider is unavailable. Check its status, credentials and quota.');
  return (await collect(Readable.fromWeb(response.body),limit,timeout)).toString('utf8');
}
function answer(result){
  if(typeof result!=='string'||!result.trim())throw Error('AI provider returned no response.');
  return result.trim().slice(0,3500);
}
// Gradio's two-request API: submit a job, then read the final server-sent event.
// Never forward the token through redirects or accept a server-provided URL.
export async function askAI(config, instruction, text, fetcher=fetch){
  if(!config.aiEndpoint||!config.aiKey||!config.aiModel)throw Error('AI is not configured.');
  if(!text.trim()||text.length>2000)throw Error('Enter 1–2000 characters.');
  const headers={'content-type':'application/json','authorization':'Bearer '+config.aiKey};
  if(config.aiProvider==='gradio'){
    const url=new URL(config.aiEndpoint);
    if(url.protocol!=='https:'||url.username||url.password||url.port||url.search||url.hash||
      !/^[a-z0-9-]+\.hf\.space$/i.test(url.hostname)||!/^\/(?:gradio_api\/)?call\/chat$/.test(url.pathname))
      throw Error('Invalid Gradio AI endpoint.');
    const signal=AbortSignal.timeout(120000);
    const response=await fetcher(url.href,{method:'POST',redirect:'error',signal,headers,
      body:JSON.stringify({data:[instruction,text]})});
    const {event_id}=JSON.parse(await readBody(response,16000,120000));
    if(typeof event_id!=='string'||!/^[a-zA-Z0-9-]{1,100}$/.test(event_id))throw Error('AI provider returned an invalid job ID.');
    const result=await fetcher(url.href+'/'+event_id,{method:'GET',redirect:'error',signal,headers:{authorization:headers.authorization,accept:'text/event-stream'}});
    const stream=await readBody(result,64000,120000);
    for(const block of stream.split(/\r?\n\r?\n/)){
      const lines=block.split(/\r?\n/);
      const event=lines.find(line=>line.startsWith('event:'))?.slice(6).trim();
      if(event==='error')throw Error('AI job failed. Check Space status and ZeroGPU quota.');
      if(event==='complete'){
        const data=lines.filter(line=>line.startsWith('data:')).map(line=>line.slice(5).trimStart()).join('\n');
        const output=JSON.parse(data);
        if(!Array.isArray(output))throw Error('AI provider returned an invalid result.');
        return answer(output[0]);
      }
    }
    throw Error('AI provider did not complete the request.');
  }
  const response=await fetcher(config.aiEndpoint,{method:'POST',redirect:'error',signal:AbortSignal.timeout(23000),
    headers,body:JSON.stringify({model:config.aiModel,messages:[{role:'system',content:instruction},{role:'user',content:text}],max_tokens:500})});
  return answer(JSON.parse(await readBody(response,256000,23000))?.choices?.[0]?.message?.content);
}
