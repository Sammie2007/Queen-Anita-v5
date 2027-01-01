import { isGroup, normalizeJid, identities, matches } from '../identity.js';
export function normalContent(content) {
  if(!content||typeof content!=='object')return null;
  // Disappearing messages may be handled in memory, but never unwrap view-once media.
  for(let i=0;i<3;i++){
    if(content.viewOnceMessage||content.viewOnceMessageV2||content.viewOnceMessageV2Extension||content.protocolMessage||content.editedMessage)return null;
    if(content.ephemeralMessage){content=content.ephemeralMessage.message;if(!content)return null;}else break;
  }
  return content;
}
function mediaOf(content){
  if(!content)return null;
  for(const kind of ['image','video','audio','sticker','document']){
    const message=content[kind+'Message'];
    if(message&&!message.viewOnce)return {kind,message};
  }
  return null;
}
export function parseMessage(m, ownIds=[]){
  const c=normalContent(m.message);if(!c)return null;
  const directMedia=mediaOf(c);
  const context=c.extendedTextMessage?.contextInfo||directMedia?.message.contextInfo||{};
  const text=typeof c.conversation==='string'?c.conversation:
    typeof c.extendedTextMessage?.text==='string'?c.extendedTextMessage.text:
    typeof directMedia?.message.caption==='string'?directMedia.message.caption:'';
  const q=normalContent(context.quotedMessage);
  const quotedMedia=mediaOf(q);
  const mentions=Array.isArray(context.mentionedJid)?context.mentionedJid.map(normalizeJid).filter(Boolean).slice(0,50):[];
  const quotedSender=normalizeJid(context.participant);
  const sameChat=!context.remoteJid||context.remoteJid===m.key.remoteJid;
  const quotedKey=q&&sameChat&&typeof context.stanzaId==='string'&&context.stanzaId&&context.stanzaId.length<=160&&quotedSender?
    {remoteJid:m.key.remoteJid,id:context.stanzaId,fromMe:matches([quotedSender],ownIds),...(isGroup(m.key.remoteJid)?{participant:quotedSender}:{})}:null;
  // Saving is stricter than in-memory conversion: do not export disappearing messages either.
  const ordinary=media=>media&&!Number(media.message.contextInfo?.expiration||0)&&!Number(context.expiration||0);
  const savableMedia=directMedia?(!m.message.ephemeralMessage&&ordinary(directMedia)?directMedia:null):(quotedKey&&!context.quotedMessage?.ephemeralMessage&&ordinary(quotedMedia)?quotedMedia:null);
  const quotedText=quotedKey&&!context.quotedMessage?.ephemeralMessage&&!Number(context.expiration||0)
    ? (q.conversation||q.extendedTextMessage?.text||(ordinary(quotedMedia)?quotedMedia.message.caption:'')||''):'';
  return {text,mentions,quotedText,quotedSender:quotedKey?quotedSender:'',quotedKey,directMedia,media:directMedia||(quotedKey?quotedMedia:null),savableMedia};
}
