import { ffmpegConvert,detect } from '../services/media.js';
import { callMediaSpace,spaceImage } from '../services/gradio-media.js';
const SA=ctx=>Boolean(ctx.config.mediaSpace);
const hasImg=ctx=>ctx.media&&['image','sticker'].includes(ctx.media.kind);
const cap=4*1024*1024;
// FFmpeg pipes can write an unknown-length WAV header; produce exact PCM sizes
// for the already bounded 16kHz mono output, before sending to our Space.
export function normalizeWave(input){
 if(detect(input)!=='wav'||input.length<44||input.length>cap)throw Error('Invalid WAV.');
 const buf=Buffer.from(input);buf.writeUInt32LE(buf.length-8,4);
 let at=12;
 while(at+8<=buf.length){
  const size=buf.readUInt32LE(at+4);
  if(buf.toString('ascii',at,at+4)==='data'){buf.writeUInt32LE(buf.length-at-8,at+4);return buf;}
  if(size>buf.length-at-8)break;
  at+=8+size+(size%2);
 }
 throw Error('Missing PCM audio data.');
}
export function registerMediaCloud(add){
 const a=(name,description,handler,options={})=>add({name,description,category:'Media',handler,...options});
 const prepared=async ctx=>ctx.withMedia(async()=>{const image=await ffmpegConvert(await ctx.readMedia(ctx.savableMedia),'cloudimage',ctx.config);if(image.length>cap)throw Error('Image too large.');return image.toString('base64');});
 for(const [name,op,label] of [['removebg','removebg','AI background removal (Sammie-Media)'],['toanime','anime','DreamShaper anime-style image edit'],['upscale','upscale','Lanczos upscale and sharpening']]){
  a(name,label,async ctx=>{
   if(!ctx.savableMedia||!['image','sticker'].includes(ctx.savableMedia.kind)||!(ctx.args==='yes'||ctx.args.startsWith('yes | ')))return ctx.reply('Reply to ordinary image media you have permission to send to your private Sammie-Media Space. Use '+ctx.config.prefix+name+' yes'+(name==='toanime'?' | optional style prompt':'')+'.');
   const data=await prepared(ctx),args=op==='anime'?[data,ctx.args.startsWith('yes | ')?ctx.args.slice(6,1006):'']:[data];
   const image=await ctx.withAI(()=>spaceImage(ctx.config.mediaSpace,op,args,ctx.config,ctx.fetcher));
   // Send transparent PNG as a document to preserve alpha.
   return ctx.send(op==='removebg'?{document:image,mimetype:'image/png',fileName:'sammie-background-removed.png'}:{image,caption:label});
  },{enabled:SA});
 }
 a('transcribe','Whisper Tiny speech transcription (up to 30 seconds)',async ctx=>{
  if(!ctx.savableMedia||!['audio','video'].includes(ctx.savableMedia.kind)||ctx.args!=='yes')return ctx.reply('Reply to ordinary speech audio/video you have permission to send to your Media Space with '+ctx.config.prefix+'transcribe yes. Processes the first 30 seconds.');
  const wav=await ctx.withMedia(async()=>normalizeWave(await ffmpegConvert(await ctx.readMedia(ctx.savableMedia),'speechwav',ctx.config)));
  const result=await ctx.withAI(()=>callMediaSpace(ctx.config.mediaSpace,'transcribe',[wav.toString('base64')],ctx.fetcher));
  return ctx.reply(result.slice(0,5000));
 },{enabled:SA});
 a('image2video','Animate a still image with a local 3-second camera zoom (not generative video)',async ctx=>{
  if(!hasImg(ctx))return ctx.reply('Attach or quote an ordinary image.');
  const video=await ctx.withMedia(async()=>ffmpegConvert(await ctx.readMedia(ctx.media),'motion',ctx.config));
  return ctx.send({video,caption:'Local camera animation • 3 seconds'});
 },{aliases:['i2v']});
 a('txt2vid','Generate an image and animate it locally (not Wan or motion synthesis)',async ctx=>{
  if(!ctx.args||ctx.args.length>1000)return ctx.reply('Enter a prompt of 1–1000 characters.');
  const image=await ctx.withAI(()=>spaceImage(ctx.config.mediaSpace,'generate',[ctx.args],ctx.config,ctx.fetcher));
  const video=await ctx.withMedia(()=>ffmpegConvert(image,'motion',ctx.config));
  return ctx.send({video,caption:'DreamShaper image + local camera animation'});
 },{enabled:SA});
 a('jail','Add a playful bars overlay to an ordinary image locally',async ctx=>{
  if(!hasImg(ctx))return ctx.reply('Attach or quote an ordinary image.');
  const image=await ctx.withMedia(async()=>ffmpegConvert(await ctx.readMedia(ctx.media),'jail',ctx.config));return ctx.send({image,caption:'Jail effect'});
 });
 a('mediahealth','Check your configured private Media Space',async ctx=>{
  return ctx.reply(await ctx.withAI(()=>callMediaSpace(ctx.config.mediaSpace,'health',[],ctx.fetcher)));
 },{enabled:SA,role:'owner'});
}
