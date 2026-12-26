import { ffmpegConvert } from '../services/media.js';
import { downloadAllowed } from '../services/download.js';

export function registerMedia(add) {
  const a=(name,description,handler,opts={})=>add({name,description,category:'Media',handler,...opts});
  const types={
    sticker: { input:['image','video','sticker'], out:b=>({sticker:b}) },
    image: {input:['image','video','sticker'],out:b=>({image:b,caption:'Converted image'})},
    audio: {input:['audio','video'],out:b=>({audio:b,mimetype:'audio/mpeg'})},
    voice: {input:['audio','video'],out:b=>({audio:b,mimetype:'audio/ogg; codecs=opus',ptt:true})},
    compress: {input:['video'],out:b=>({video:b,caption:'Compressed video'})}
  };
  for(const [name,description] of [['sticker','Make a sticker from attached/quoted media'],['image','Convert sticker or media to image'],['audio','Extract audio from your attached media'],['voice','Convert your audio to voice note'],['compress','Compress a short video']]){
    a(name,description,async ctx=>{
      const media=ctx.media;
      if(!media||!types[name].input.includes(media.kind))return ctx.reply('Attach supported media or reply to a normal media message. View-once and deleted messages are not processed.');
      const out=await ctx.withMedia(async()=>ffmpegConvert(await ctx.readMedia(media),name,ctx.config));
      return ctx.send(types[name].out(out));
    },{aliases:name==='sticker'?['s','stiker']:name==='image'?['toimage']:name==='audio'?['toaudio','tomp3']:[]});
  }
  a('download','Fetch an authorized direct image or PDF URL',async ctx=>{
    if(!ctx.config.downloadHosts.length)return ctx.reply('Direct downloads are off. Configure authorized hosts first.');
    if(!ctx.args||ctx.args.length>2000)return ctx.reply('Provide a direct authorized HTTPS image or PDF link.');
    const {buffer,type}=await ctx.withMedia(()=>downloadAllowed(ctx.args,ctx.config));
    return ctx.send(type==='application/pdf'?{document:buffer,mimetype:type,fileName:'download.pdf'}:{image:buffer,caption:'Authorized file'});
  },{enabled:ctx=>ctx.config.downloadHosts.length>0});
  a('react','React to the quoted message with one emoji',async ctx=>{
    if(!ctx.quotedKey||!/^\p{Extended_Pictographic}(?:\uFE0F|\p{Emoji_Modifier})?$/u.test(ctx.args))return ctx.reply('Reply to a normal message with '+ctx.config.prefix+'react 👍.');
    return ctx.send({react:{text:ctx.args,key:ctx.quotedKey}});
  });
}
