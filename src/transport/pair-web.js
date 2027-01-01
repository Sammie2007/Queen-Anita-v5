import http from 'node:http';
import { randomBytes,timingSafeEqual } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { collect } from '../services/media.js';

const escapeHtml=value=>String(value).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;').replaceAll("'",'&#39;');
export async function startPairWeb({controller,port=8765,onReady=()=>{},brandName='Sammie-MD'}){
  const safeName=escapeHtml(brandName), safeInitial=escapeHtml(Array.from(brandName.trim())[0]?.toUpperCase()||'S');
  const token=randomBytes(32).toString('hex');
  const assets=await Promise.all([['/','pair.html','text/html; charset=utf-8'],['/pair.css','pair.css','text/css; charset=utf-8'],['/pair.js','pair.js','text/javascript; charset=utf-8']].map(async ([route,name,type])=>[route,{body:await readFile(new URL('../../public/'+name,import.meta.url)),type}]));
  const files=new Map(assets);
  const page=files.get('/');
  page.body=Buffer.from(page.body.toString('utf8').replaceAll('__BOT_NAME__',()=>safeName).replaceAll('__BOT_INITIAL__',()=>safeInitial));
  const auth=header=>{
    const s=typeof header==='string'?header:'';
    const a=Buffer.from(s),b=Buffer.from('Bearer '+token);
    return a.length===b.length&&timingSafeEqual(a,b);
  };
  let origin='';
  const server=http.createServer(async(req,res)=>{
    const respond=(status,body,type='application/json; charset=utf-8')=>{
      res.writeHead(status,{'content-type':type,'cache-control':'no-store','x-content-type-options':'nosniff','referrer-policy':'no-referrer','x-frame-options':'DENY','content-security-policy':"default-src 'none'; style-src 'self'; script-src 'self'; connect-src 'self'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'"});
      res.end(type.startsWith('application/json')?JSON.stringify(body):body);
    };
    try{
      if(req.headers.host!==origin.replace('http://','')||!['127.0.0.1','::ffff:127.0.0.1'].includes(req.socket.remoteAddress))return respond(403,{error:'Local access only.'});
      if(req.method==='GET'&&files.has(req.url)){const f=files.get(req.url);return respond(200,f.body,f.type);}
      if(!auth(req.headers.authorization))return respond(401,{error:'Open the private pairing URL from the terminal.'});
      if(req.method==='GET'&&req.url==='/api/status')return respond(200,controller.status());
      if(req.method==='POST'&&req.url==='/api/pair'){
        if(req.headers.origin!==origin||!String(req.headers['content-type']).startsWith('application/json'))return respond(403,{error:'Invalid request origin.'});
        const body=JSON.parse((await collect(req,256,5000)).toString('utf8'));
        if(typeof body.phone!=='string'||body.phone.length>20)return respond(400,{error:'Enter a valid phone number.'});
        try{return respond(200,await controller.request(body.phone));}catch(err){return respond(400,{error:err.message});}
      }
      return respond(404,{error:'Not found.'});
    }catch{if(!res.headersSent&&!res.destroyed)respond(400,{error:'Invalid request.'});}
  });
  server.requestTimeout=8000;server.headersTimeout=5000;server.keepAliveTimeout=2000;server.maxConnections=16;
  await new Promise((resolve,reject)=>{server.once('error',reject);server.listen(port,'127.0.0.1',resolve);});
  origin='http://127.0.0.1:'+server.address().port;
  const url=origin+'/#'+token;onReady(url);
  return {url,origin,close:()=>new Promise(resolve=>server.close(resolve))};
}
