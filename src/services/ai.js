import { collect } from './media.js';
import { Readable } from 'node:stream';
export async function askAI(config, instruction, text, fetcher=fetch){
  if(!config.aiEndpoint||!config.aiKey||!config.aiModel)throw Error('AI is not configured.');
  if(!text.trim()||text.length>2000)throw Error('Enter 1–2000 characters.');
  const response=await fetcher(config.aiEndpoint,{method:'POST',redirect:'error',signal:AbortSignal.timeout(23000),
    headers:{'content-type':'application/json','authorization':'Bearer '+config.aiKey},body:JSON.stringify({model:config.aiModel,messages:[{role:'system',content:instruction},{role:'user',content:text}],max_tokens:500})});
  if(!response.ok||!response.body)throw Error('AI provider is unavailable.');
  const body=await collect(Readable.fromWeb(response.body),256000,23000);
  const result=JSON.parse(body.toString('utf8'))?.choices?.[0]?.message?.content;
  if(typeof result!=='string'||!result.trim())throw Error('AI provider returned no response.');
  return result.trim().slice(0,3500);
}
