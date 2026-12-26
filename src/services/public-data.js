import { Readable } from 'node:stream';
import { collect } from './media.js';
const hosts=new Set(['geocoding-api.open-meteo.com','api.open-meteo.com','api.github.com','registry.npmjs.org','en.wikipedia.org','api.dictionaryapi.dev','api.jikan.moe','hn.algolia.com','is.gd']);
export async function publicJson(url,fetcher=fetch){
 const u=new URL(url);
 if(u.protocol!=='https:'||!hosts.has(u.hostname)||u.username||u.password||u.port||u.hash)throw Error('Unsupported public data service.');
 const response=await fetcher(u.href,{redirect:'error',signal:AbortSignal.timeout(12000),headers:{accept:'application/json','user-agent':'Sammie-MD/1.0 (personal bot)'}});
 if(response.status===404)return null;
 if(!response.ok||!response.body)throw Error('Public service unavailable.');
 return JSON.parse((await collect(Readable.fromWeb(response.body),512000,12000)).toString('utf8'));
}
export const serviceUrl=(base,params)=>{const url=new URL(base);url.search=new URLSearchParams(params);return url.href;};
