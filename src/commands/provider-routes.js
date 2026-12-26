import { textModels,imageModels,textRoute,imageRoute,generateImage,askVision } from '../services/providers.js';
import { spaceImage } from '../services/gradio-media.js';
import { ffmpegConvert } from '../services/media.js';
import { askAI } from '../services/ai.js';
export function registerProviderRoutes(add){
 for(const name of textModels)add({name,category:'AI',description:'Ask the explicitly configured '+name+' model',enabled:ctx=>Boolean(textRoute(ctx.config,name)),handler:async ctx=>{
  if(!ctx.args)return ctx.reply('Enter a prompt. Only prompt text is sent to the configured provider.');
  const route=textRoute(ctx.config,name);
  return ctx.reply(await ctx.withAI(()=>askAI(route,'You are a helpful assistant. Use only the explicit prompt.',ctx.args,ctx.fetcher)));
 }});
 for(const name of ['text2img',...imageModels])add({name,category:'AI Images',description:'Generate an image with the configured '+name+' route',aliases:name==='text2img'?['imagine','diffusion']:[],enabled:ctx=>Boolean(imageRoute(ctx.config,name)||(['text2img','dreamshaper'].includes(name)&&ctx.config.mediaSpace)),handler:async ctx=>{
  if(!ctx.args||ctx.args.length>1000)return ctx.reply('Enter an image prompt of 1–1000 characters.');
  const route=imageRoute(ctx.config,name);
  const image=await ctx.withAI(()=>route?generateImage(route,ctx.args,ctx.config,ctx.fetcher):spaceImage(ctx.config.mediaSpace,'generate',[ctx.args],ctx.config,ctx.fetcher));
  return ctx.send({image,caption:'Generated with '+(route?route.model.slice(0,160):'DreamShaper 8 • Sammie-Media')});
 }});
 add({name:'vision',category:'AI',description:'Analyze an explicitly authorized ordinary image using a configured vision model',enabled:ctx=>Boolean(ctx.config.aiRoutes?.vision?.key),handler:async ctx=>{
  const prompt=/^yes\s*\|\s*(.{1,1000})$/su.exec(ctx.args)?.[1];
  if(!ctx.media||!['image','sticker'].includes(ctx.media.kind)||!prompt)return ctx.reply('Attach or quote an ordinary image you have permission to share with the vision provider, and use vision yes | question.');
  const image=await ctx.withMedia(async()=>ffmpegConvert(await ctx.readMedia(ctx.media),'image',ctx.config));
  return ctx.reply(await ctx.withAI(()=>askVision(ctx.config.aiRoutes.vision,prompt,image,ctx.config,ctx.fetcher)));
 }});
 add({name:'providers',category:'AI',description:'Show enabled and optional models, without keys',handler:ctx=>ctx.reply('Default AI: '+(ctx.config.aiKey&&ctx.config.aiEndpoint?ctx.config.aiModel:'off')+'\nText routes available: '+([...textModels.filter(n=>textRoute(ctx.config,n)),...(ctx.config.aiRoutes?.vision?.key?['vision']:[])].join(', ')||'none')+'\nImage routes available: '+(['text2img',...imageModels].filter(n=>(imageRoute(ctx.config,n)||(['text2img','dreamshaper'].includes(n)&&ctx.config.mediaSpace))).join(', ')||'none')+'\nMedia Space: '+(ctx.config.mediaSpace?'configured':'off')+'\nOther routes need an owner-authorized compatible API. Availability and cost depend on the provider.')});
}
