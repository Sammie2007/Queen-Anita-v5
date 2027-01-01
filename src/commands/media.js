import { ffmpegConvert, detect, audioEffects, imageEffects } from '../services/media.js';
import { downloadAllowed } from '../services/download.js';
import { normalizeJid, matches } from '../identity.js';

export function registerMedia(add) {
  const a=(name,description,handler,opts={})=>add({name,description,category:'Media',handler,...opts});
  const types={
    sticker: { input:['image','video','sticker'], out:b=>({sticker:b}) },
    image: {input:['image','video','sticker'],out:b=>({image:b,caption:'Converted image'})},
    audio: {input:['audio','video'],out:b=>({audio:b,mimetype:'audio/mpeg'})},
    voice: {input:['audio','video'],out:b=>({audio:b,mimetype:'audio/ogg; codecs=opus',ptt:true})},
    hdvideo: {input:['video'],out:b=>({video:b,caption:'Sharpened/upscaled video (not AI restoration)'})},
    compress: {input:['video'],out:b=>({video:b,caption:'Compressed video'})},
    tovideo: {input:['image','sticker','video'],out:b=>({video:b,caption:'Converted video'})}
  };
  for(const [name,description] of [['sticker','Make a sticker from attached/quoted media'],['image','Convert sticker or media to image'],['audio','Extract audio from your attached media'],['voice','Convert your audio to voice note'],['compress','Compress a short video'],['hdvideo','Sharpen and upscale a short video locally'],['tovideo','Convert ordinary sticker/image to short video']]){
    a(name,description,async ctx=>{
      const media=ctx.media;
      if(!media||!types[name].input.includes(media.kind))return ctx.reply('Attach supported media or reply to a normal media message. View-once and deleted messages are not processed.');
      const out=await ctx.withMedia(async()=>ffmpegConvert(await ctx.readMedia(media),name,ctx.config));
      return ctx.send(types[name].out(out));
    },{aliases:name==='sticker'?['s','stiker']:name==='image'?['toimage','toimg']:name==='audio'?['toaudio','tomp3','saudio','ttmp3']:name==='voice'?['tovn','toptt']:[]});
  }
  const descriptions={bass:'Bass boost',deep:'Lower pitch',fast:'Speed up',slow:'Slow down',nightcore:'Higher pitch and tempo',reverse:'Reverse audio',robot:'Robot effect',smooth:'Gentle low-pass filter',chipmunk:'High-pitch effect',crunch:'Gentle lo-fi effect',normalize:'Normalize audio level',hd:'Sharpen and upscale (not AI restoration)',grayscale:'Black and white',brighten:'Brighten image',blur:'Blur image'};
  for(const name of Object.keys(audioEffects)){
    a(name,descriptions[name]+' on attached/quoted audio',async ctx=>{
      if(name==='reverse'&&ctx.args&&!ctx.media)return ctx.reply([...ctx.args].reverse().join(''));
      if(!ctx.media||!['audio','video'].includes(ctx.media.kind))return ctx.reply('Reply to ordinary audio or video you have permission to edit.');
      const audio=await ctx.withMedia(async()=>ffmpegConvert(await ctx.readMedia(ctx.media),name,ctx.config));
      return ctx.send({audio,mimetype:'audio/mpeg'});
    },{aliases:name==='deep'?['fat']:name==='chipmunk'?['tupai']:name==='crunch'?['blown']:[]});
  }
  for(const name of Object.keys(imageEffects)){
    a(name,descriptions[name],async ctx=>{
      if(!ctx.media||!['image','sticker'].includes(ctx.media.kind))return ctx.reply('Attach or reply to an ordinary image.');
      const image=await ctx.withMedia(async()=>ffmpegConvert(await ctx.readMedia(ctx.media),name,ctx.config));
      return ctx.send({image,caption:descriptions[name]});
    },{aliases:name==='hd'?['hdr']:[]});
  }
  a('download','Fetch an authorized direct image or PDF URL',async ctx=>{
    if(!ctx.config.downloadHosts.length)return ctx.reply('Direct downloads are off. Configure authorized hosts first.');
    if(!ctx.args||ctx.args.length>2000)return ctx.reply('Provide a direct authorized HTTPS image or PDF link.');
    const {buffer,type}=await ctx.withMedia(()=>downloadAllowed(ctx.args,ctx.config));
    return ctx.send(type==='application/pdf'?{document:buffer,mimetype:type,fileName:'download.pdf'}:{image:buffer,caption:'Authorized file'});
  },{enabled:ctx=>ctx.config.downloadHosts.length>0,aliases:['dl','aio']});
  a('react','React to the quoted message with one emoji',async ctx=>{
    if(!ctx.quotedKey||!/^\p{Extended_Pictographic}(?:\uFE0F|\p{Emoji_Modifier})?$/u.test(ctx.args))return ctx.reply('Reply to a normal message with '+ctx.config.prefix+'react 👍.');
    return ctx.send({react:{text:ctx.args,key:ctx.quotedKey}});
  });
  a('save','Save normal media in your own self-chat',async ctx=>{
    if(ctx.group||!matches([normalizeJid(ctx.chat)],ctx.ownIds))return ctx.reply('Use '+ctx.config.prefix+'save in your own self-chat only.');
    const media=ctx.savableMedia;
    if(!media||!['image','video','audio','sticker'].includes(media.kind))return ctx.reply('Attach or reply to ordinary media you have permission to keep. View-once and disappearing media cannot be saved.');
    const formats={jpeg:['jpg','image/jpeg','image'],png:['png','image/png','image'],webp:['webp','image/webp','image','sticker'],gif:['gif','image/gif','image'],mp4:['mp4','video/mp4','video'],ogg:['ogg','audio/ogg','audio'],mp3:['mp3','audio/mpeg','audio'],wav:['wav','audio/wav','audio']};
    return ctx.withMedia(async()=>{
      const buffer=await ctx.readMedia(media),format=formats[detect(buffer)];
      if(!format||!format.slice(2).includes(media.kind))return ctx.reply('Unsupported media format.');
      return ctx.send({document:buffer,fileName:'sammie-saved.'+format[0],mimetype:format[1]});
    });
  },{role:'owner'});
}
