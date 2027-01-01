import https from 'node:https';
import { resolve4 } from 'node:dns/promises';
import { isIP } from 'node:net';
import { collect, detect } from './media.js';
export function publicIPv4(address){
  if(isIP(address)!==4)return false;
  const [a,b,c]=address.split('.').map(Number);
  return !(a===0||a===10||a===127||a>=224||(a===100&&b>=64&&b<=127)||(a===169&&b===254)||(a===172&&b>=16&&b<=31)||(a===192&&(b===0||b===168||(b===88&&c===99)))||(a===198&&(b===18||b===19||b===51&&c===100))||(a===203&&b===0&&c===113));
}
export function validateDownload(raw, allowed){
  const url=new URL(raw);
  if(url.protocol!=='https:'||url.username||url.password||url.hash||url.port||!allowed.includes(url.hostname.toLowerCase())||isIP(url.hostname))throw Error('Use an authorized HTTPS host listed in DOWNLOAD_HOSTS.');
  return url;
}
export async function downloadAllowed(raw,config){
  const url=validateDownload(raw,config.downloadHosts);
  const ipList=await Promise.race([resolve4(url.hostname),new Promise((_,rej)=>{const t=setTimeout(()=>rej(Error('DNS timed out.')),5000);t.unref?.();})]);
  if(!ipList.length||ipList.some(x=>!publicIPv4(x)))throw Error('Host does not resolve exclusively to public IPv4 addresses.');
  const addr=ipList[0];
  return new Promise((resolve,reject)=>{
    const req=https.get(url,{agent:false,lookup:(name,opts,cb)=>opts?.all?cb(null,[{address:addr,family:4}]):cb(null,addr,4),headers:{'user-agent':'Sammie-MD/1.0','accept':'image/png,image/jpeg,image/webp,application/pdf'}},async res=>{
      try{
        if(res.statusCode!==200){res.destroy();throw Error('Only direct 200 responses are supported; redirects are blocked.');}
        const type=String(res.headers['content-type']||'').split(';')[0].toLowerCase();
        const types={'image/png':'png','image/jpeg':'jpeg','image/webp':'webp','application/pdf':'pdf'};
        if(!Object.hasOwn(types,type)||Number(res.headers['content-length']||0)>config.maxMedia){res.destroy();throw Error('Only bounded JPEG, PNG, WebP and PDF files are supported.');}
        const buffer=await collect(res,config.maxMedia);
        if(detect(buffer)!==types[type])throw Error('Downloaded file did not match its declared type.');
        resolve({buffer,type});
      }catch(err){reject(err);}
    });
    const timeout=setTimeout(()=>req.destroy(Error('Download timed out.')),15000);timeout.unref?.();
    req.on('close',()=>clearTimeout(timeout));req.on('error',reject);
  });
}
