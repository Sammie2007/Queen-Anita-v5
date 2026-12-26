import test from 'node:test';
import assert from 'node:assert/strict';
import { Readable } from 'node:stream';
import { spawnSync } from 'node:child_process';
import { readConfig } from '../src/config.js';
import { collect,detect,ffmpegConvert,audioEffects,imageEffects } from '../src/services/media.js';
import { publicIPv4,validateDownload } from '../src/services/download.js';
import { askVision } from '../src/services/providers.js';
import { runLocal } from '../src/services/local-tools.js';
import { askAI } from '../src/services/ai.js';
import { createPairing } from '../src/transport/pairing.js';
import { startPairWeb } from '../src/transport/pair-web.js';
import { wireSocket,createRecentMessages } from '../src/transport/whatsapp.js';
import { EventEmitter } from 'node:events';

test('stream bounds reject oversized media',async()=>{
  assert.equal((await collect(Readable.from([Buffer.from('abc')]),3)).toString(),'abc');
  await assert.rejects(()=>collect(Readable.from([Buffer.alloc(4)]),3),/size/);
});
test('file signatures restrict recognized formats',()=>{
  assert.equal(detect(Buffer.from('%PDF-test')),'pdf');
  assert.equal(detect(Buffer.from('<html>bad</html>')),undefined);
});
test('download URL blocks arbitrary hosts, credentials, HTTP and private ranges',()=>{
  const allowed=['example.com'];assert.equal(validateDownload('https://example.com/a.png',allowed).hostname,'example.com');
  for(const url of ['http://example.com/a','https://u:p@example.com/a','https://evil.example.com/a','https://127.0.0.1/','https://example.com:444/a']) assert.throws(()=>validateDownload(url,allowed));
  for(const ip of ['127.0.0.1','10.1.1.1','169.254.169.254','172.20.3.2','192.168.1.1','100.64.0.1','203.0.113.1','::1'])assert.equal(publicIPv4(ip),false);
  assert.equal(publicIPv4('8.8.8.8'),true);
});
test('AI only forwards explicit prompt to configured provider',async()=>{
  const config=readConfig({AI_ENDPOINT:'https://example.com/chat',AI_API_KEY:'test-placeholder',AI_MODEL:'test-model'});
  let request;
  const result=await askAI(config,'instruction','explicit prompt',async(url,options)=>{request={url,options};return new Response(JSON.stringify({choices:[{message:{content:'mock answer'}}]}));});
  assert.equal(result,'mock answer');
  const body=JSON.parse(request.options.body);assert.equal(body.messages.length,2);assert.equal(body.messages[1].content,'explicit prompt');assert.equal(request.options.redirect,'error');
});
test('FFmpeg conversion produces actual local WebP and PNG, no network',async t=>{
  if(spawnSync('ffmpeg',['-version'],{stdio:'ignore'}).status!==0)return t.skip('FFmpeg unavailable');
  const gen=spawnSync('ffmpeg',['-hide_banner','-loglevel','error','-f','lavfi','-i','color=c=red:s=32x32','-frames:v','1','-threads','1','-c:v','png','-f','image2pipe','pipe:1']);
  assert.equal(gen.status,0,gen.stderr?.toString());const config=readConfig({});
  const sticker=await ffmpegConvert(gen.stdout,'sticker',config);assert.equal(detect(sticker),'webp');
  const png=await ffmpegConvert(sticker,'image',config);assert.equal(detect(png),'png');
});
test('pairing waits for QR readiness and clears code after linked',async()=>{
  let requests=0,time=1800000000000;const sock={async requestPairingCode(phone){requests++;assert.equal(phone,'2348012345678');return 'ABCD1234';}};
  const c=createPairing({sock,now:()=>time});
  assert.equal((await c.request('2348012345678')).phase,'waiting');assert.equal(requests,0);
  await c.update({qr:'unexposed'});assert.equal(c.status().code,'ABCD1234');assert.equal(requests,1);
  await assert.rejects(()=>c.request('2348012345678'),/already active/);
  await c.update({connection:'open'});assert.equal(c.status().phase,'linked');assert.equal(c.status().code,'');
  await assert.rejects(()=>c.request('2348012345678'),/saved session/);
});
test('pairing expiration and retries do not reuse a saved code',async()=>{
  let time=1800000000000;const c=createPairing({sock:{async requestPairingCode(){return 'ABCD1234';}},now:()=>time});
  await c.update({qr:'ready'});await c.request('2348012345678');time+=120001;
  assert.equal(c.status().code,'');assert.equal(c.status().phase,'waiting');
});
test('local pairing page protects API with secret token and origin',async()=>{
  const controller={status:()=>({phase:'waiting',code:''}),request:async phone=>({phase:'requesting',accepted:phone==='2348012345678'})};
  const server=await startPairWeb({controller,port:0});
  try{
    const token=server.url.split('#')[1],headers={authorization:'Bearer '+token};
    let r=await fetch(server.origin+'/');assert.equal(r.status,200);assert.match(await r.text(),/Sammie-MD/);
    r=await fetch(server.origin+'/api/status');assert.equal(r.status,401);
    r=await fetch(server.origin+'/api/status',{headers});assert.equal(r.status,200);
    r=await fetch(server.origin+'/api/pair',{method:'POST',headers:{...headers,'content-type':'application/json',origin:'https://evil.example'},body:'{"phone":"2348012345678"}'});assert.equal(r.status,403);
    r=await fetch(server.origin+'/api/pair',{method:'POST',headers:{...headers,'content-type':'application/json',origin:server.origin},body:'{"phone":"2348012345678"}'});assert.equal(r.status,200);assert.equal((await r.json()).accepted,true);
  }finally{await server.close();}
});
test('adapter ignores historical upserts, remembers outgoing retry content, invokes call rejection only on opt-in',async()=>{
  const ev=new EventEmitter(),rejected=[],handled=[],recent=createRecentMessages();
  const sock={ev,async rejectCall(...x){rejected.push(x);}};
  wireSocket({sock,bot:{enqueue(s,m){handled.push(m);},participants(){}},pairing:{update(){}},config:{name:'Test',antiCall:true},saveCreds(){},recent});
  const m={key:{remoteJid:'1234567@s.whatsapp.net',id:'a',fromMe:true},message:{conversation:'hello'}};
  ev.emit('messages.upsert',{type:'append',messages:[m]});assert.equal(handled.length,0);assert.deepEqual(recent.get(m.key),m.message);
  ev.emit('messages.upsert',{type:'notify',messages:[m]});assert.equal(handled.length,1);
  ev.emit('call',[{id:'c',from:'1234567@s.whatsapp.net',status:'offer'}]);await new Promise(r=>setImmediate(r));assert.equal(rejected.length,1);
});
test('real FFmpeg converts synthetic audio and a short video with bounded outputs',async t=>{
  if(spawnSync('ffmpeg',['-version'],{stdio:'ignore'}).status!==0)return t.skip('FFmpeg unavailable');
  const config=readConfig({});
  const tone=spawnSync('ffmpeg',['-hide_banner','-loglevel','error','-f','lavfi','-i','sine=frequency=440:duration=0.25','-c:a','pcm_s16le','-f','wav','pipe:1']);
  assert.equal(tone.status,0);
  const audio=await ffmpegConvert(tone.stdout,'audio',config);assert.equal(detect(audio),'mp3');
  const voice=await ffmpegConvert(tone.stdout,'voice',config);assert.equal(detect(voice),'ogg');
  const video=spawnSync('ffmpeg',['-hide_banner','-loglevel','error','-f','lavfi','-i','color=c=blue:s=32x32:d=0.5','-c:v','libx264','-threads','1','-movflags','frag_keyframe+empty_moov','-f','mp4','pipe:1']);
  assert.equal(video.status,0,video.stderr?.toString());
  const output=await ffmpegConvert(video.stdout,'compress',config);assert.equal(detect(output),'mp4');
  assert.equal(detect(await ffmpegConvert(video.stdout,'hdvideo',config)),'mp4');
});
test('all new fixed audio and image effects render valid local media',async t=>{
  if(spawnSync('ffmpeg',['-version'],{stdio:'ignore'}).status!==0)return t.skip('FFmpeg unavailable');
  const config=readConfig({});
  const tone=spawnSync('ffmpeg',['-hide_banner','-loglevel','error','-f','lavfi','-i','sine=frequency=440:duration=0.25','-c:a','pcm_s16le','-f','wav','pipe:1']);
  assert.equal(tone.status,0,tone.stderr.toString());
  for(const name of Object.keys(audioEffects)){
    const output=await ffmpegConvert(tone.stdout,name,config);
    assert.equal(detect(output),'mp3',name);
    assert.ok(output.length>128&&output.length<config.maxMedia,name);
  }
  const picture=spawnSync('ffmpeg',['-hide_banner','-loglevel','error','-f','lavfi','-i','color=c=blue:s=64x64','-frames:v','1','-threads','1','-c:v','png','-f','image2pipe','pipe:1']);
  assert.equal(picture.status,0,picture.stderr.toString());
  for(const name of Object.keys(imageEffects)){
    const output=await ffmpegConvert(picture.stdout,name,config);
    assert.equal(detect(output),'png',name);assert.ok(output.length<config.maxMedia,name);
  }
  const output=await ffmpegConvert(picture.stdout,'tovideo',config);assert.equal(detect(output),'mp4');
  const sticker=await ffmpegConvert(picture.stdout,'sticker',config);
  assert.equal(detect(await ffmpegConvert(sticker,'tovideo',config)),'mp4');
});
test('pairing page uses safe configured branding instead of fixed Anita/Sammie text',async()=>{
  const server=await startPairWeb({controller:{status:()=>({phase:'waiting'})},port:0,brandName:'My <Bot> & Co'});
  try{
    const page=await (await fetch(server.origin+'/')).text();
    assert.match(page,/My &lt;Bot&gt; &amp; Co/);
    assert.doesNotMatch(page,/My <Bot>/);
    assert.doesNotMatch(page,/__BOT_NAME__/);
  }finally{await server.close();}
});

test('private Gradio AI authenticates both requests and sends only explicit prompt',async()=>{
  const endpoint='https://jinwah-sammie-ai.hf.space/gradio_api/call/chat';
  const config=readConfig({AI_PROVIDER:'gradio',AI_ENDPOINT:endpoint,AI_API_KEY:'test-token',AI_MODEL:'model'});
  const calls=[];
  const result=await askAI(config,'instruction','explicit text',async(url,options)=>{
    calls.push({url,options});
    if(calls.length===1)return new Response(JSON.stringify({event_id:'job-123'}));
    return new Response('event: heartbeat\r\ndata: null\r\n\r\nevent: complete\r\ndata: ["Mock cloud answer"]\r\n\r\n');
  });
  assert.equal(result,'Mock cloud answer');
  assert.equal(calls.length,2);
  assert.equal(calls[0].url,endpoint);
  assert.equal(calls[1].url,endpoint+'/job-123');
  assert.deepEqual(JSON.parse(calls[0].options.body),{data:['instruction','explicit text']});
  assert.equal(calls[1].options.method,'GET');
  for(const {options} of calls){
    assert.equal(options.headers.authorization,'Bearer test-token');
    assert.equal(options.redirect,'error');
  }
});

test('Gradio AI validates endpoint and rejects unsafe job IDs without a second request',async()=>{
  const valid='https://jinwah-sammie-ai.hf.space/call/chat';
  const env={AI_PROVIDER:'gradio',AI_API_KEY:'test-token',AI_MODEL:'model'};
  for(const endpoint of ['https://evil.example/call/chat','https://jinwah-sammie-ai.hf.space.evil.example/call/chat','https://jinwah-sammie-ai.hf.space/call/chat?q=x','https://jinwah-sammie-ai.hf.space:444/call/chat','https://jinwah-sammie-ai.hf.space/wrong','https://user:pw@jinwah-sammie-ai.hf.space/call/chat']){
    assert.throws(()=>readConfig({...env,AI_ENDPOINT:endpoint}));
  }
  assert.throws(()=>readConfig({AI_PROVIDER:'unknown'}));
  const config=readConfig({...env,AI_ENDPOINT:valid});
  let calls=0;
  await assert.rejects(()=>askAI(config,'instruction','text',async()=>{calls++;return new Response(JSON.stringify({event_id:'../../evil'}));}),/invalid job ID/);
  assert.equal(calls,1);
  await assert.rejects(()=>askAI({...config,aiEndpoint:'https://evil.example/call/chat'},'instruction','text',async()=>{throw Error('must not fetch');}),/Invalid Gradio AI endpoint/);
});

test('Gradio AI returns controlled errors for queue failure, invalid response and oversized body',async()=>{
  const config=readConfig({AI_PROVIDER:'gradio',AI_ENDPOINT:'https://sam-ai.hf.space/call/chat',AI_API_KEY:'test-token',AI_MODEL:'model'});
  const run=stream=>askAI(config,'instruction','text',async(_url,{method})=>method==='POST'
    ?new Response('{"event_id":"job"}'):new Response(stream));
  await assert.rejects(()=>run('event: error\ndata: ["do not expose server error"]\n\n'),/AI job failed/);
  await assert.rejects(()=>run('event: heartbeat\ndata: null\n\n'),/did not complete/);
  await assert.rejects(()=>run('event: complete\ndata: []\n\n'),/no response/);
  await assert.rejects(()=>run('x'.repeat(65000)),/size limit/);
});

test('vision sends only the supplied picture and prompt to the explicitly configured model',async()=>{
 const config=readConfig({AI_ROUTES_JSON:'{"vision":{"endpoint":"https://example.org/chat","model":"vision-test","keyEnv":"VISION_KEY"}}',VISION_KEY:'secret'});
 const png=Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVQIHWP4z8DwHwAFgAI/ScLttAAAAABJRU5ErkJggg==','base64');
 const result=await askVision(config.aiRoutes.vision,'describe this',png,config,async(url,options)=>{
  assert.equal(url,'https://example.org/chat');assert.equal(options.redirect,'error');
  const body=JSON.parse(options.body);assert.equal(body.model,'vision-test');
  assert.deepEqual(body.messages,[{role:'user',content:[{type:'text',text:'describe this'},{type:'image_url',image_url:{url:'data:image/png;base64,'+png.toString('base64')}}]}]);
  return Response.json({choices:[{message:{content:'description'}}]});
 });
 assert.equal(result,'description');
});
test('local optional tools use stdin/stdout without shell expansion and enforce output limits',async()=>{
 const input=Buffer.from('hello; $(whoami)');
 const result=await runLocal(process.execPath,['-e','process.stdin.pipe(process.stdout)'],input);
 assert.deepEqual(result,input);
 await assert.rejects(()=>runLocal(process.execPath,['-e','process.stdout.write("123")'],Buffer.alloc(0),2),/too large/);
});

test('Media Space authenticates both requests, accepts inline PNG and rejects redirects or malformed job IDs',async()=>{
 const {callMediaSpace,spaceImage}=await import('../src/services/gradio-media.js');
 const cfg=readConfig({MEDIA_HF_TOKEN:'private-test-key'});
 const png=Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVQIHWP4z8DwHwAFgAI/ScLttAAAAABJRU5ErkJggg==','base64');
 const seen=[];
 const result=await spaceImage(cfg.mediaSpace,'generate',['A flower'],cfg,async(url,opt)=>{
  seen.push({url,opt});
  if(seen.length===1)return Response.json({event_id:'test-id'});
  return new Response('event: complete\ndata: '+JSON.stringify([png.toString('base64')])+'\n\n');
 });
 assert.deepEqual(result,png);
 assert.deepEqual(JSON.parse(seen[0].opt.body),{data:['A flower']});
 assert.equal(seen[1].url,'https://jinwah-sammie-media.hf.space/gradio_api/call/generate/test-id');
 assert.ok(seen.every(x=>x.opt.redirect==='error'&&x.opt.headers.authorization==='Bearer private-test-key'));
 await assert.rejects(()=>callMediaSpace(cfg.mediaSpace,'health',[],async()=>Response.json({event_id:'../../bad'})),/Invalid Media Space job ID/);
 assert.throws(()=>readConfig({MEDIA_HF_TOKEN:'private',MEDIA_HF_ENDPOINT:'https://not-a-space.example/gradio_api/call'}));
});
test('local media effects produce actual motion MP4, bars overlay PNG and a corrected PCM WAV',async t=>{
 if(spawnSync('ffmpeg',['-version'],{stdio:'ignore'}).status!==0)return t.skip('FFmpeg unavailable');
 const {normalizeWave}=await import('../src/commands/media-cloud.js');
 const config=readConfig({});
 const picture=spawnSync('ffmpeg',['-hide_banner','-loglevel','error','-f','lavfi','-i','color=c=blue:s=64x64','-frames:v','1','-threads','1','-c:v','png','-f','image2pipe','pipe:1']);
 assert.equal(picture.status,0);
 assert.equal(detect(await ffmpegConvert(picture.stdout,'jail',config)),'png');
 assert.equal(detect(await ffmpegConvert(picture.stdout,'motion',config)),'mp4');
 const tone=spawnSync('ffmpeg',['-hide_banner','-loglevel','error','-f','lavfi','-i','sine=frequency=440:duration=0.25','-c:a','pcm_s16le','-f','wav','pipe:1']);
 const wav=normalizeWave(await ffmpegConvert(tone.stdout,'speechwav',config));
 assert.equal(detect(wav),'wav');assert.equal(wav.readUInt32LE(4),wav.length-8);
});
