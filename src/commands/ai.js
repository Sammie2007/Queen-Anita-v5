import { askAI } from '../services/ai.js';
const configured = ctx => Boolean(ctx.config.aiEndpoint&&ctx.config.aiKey&&ctx.config.aiModel);
export function registerAI(add){
  const a=(name,description,instruction,opts={})=>add({name,description,category:'AI',enabled:configured,handler:async ctx=>{
    if(!ctx.args)return ctx.reply('Provide the text explicitly. It will be sent to the configured AI provider; no chat history is included.');
    return ctx.reply(await ctx.withAI(()=>askAI(ctx.config,instruction,ctx.args,ctx.fetcher)));
  },...opts});
  a('ai','Ask the configured AI assistant','You are a concise and helpful assistant. Do not claim access to private WhatsApp data.');
  a('strict','Direct, evidence-focused Sammie-AI mode (prompt profile)','Answer directly. Prioritize accuracy over agreement; correct false premises, distinguish verified facts from guesses, state uncertainty plainly, never fabricate sources, and avoid unnecessary flattery. Give a concise useful answer.');
  a('translate','Translate: language | text','Translate the supplied text into the requested language. Return the translation only.');
  a('summarize','Summarize provided text','Summarize only the user-provided text concisely.');
  a('rewrite','Polish provided text','Rewrite the supplied text for clarity, preserving facts and intent.');
}
