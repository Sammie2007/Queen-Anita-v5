const normalize=t=>String(t||'').normalize('NFKC').toLowerCase();
const escapeRE=s=>s.replace(/[.*+?^$(){}|[\]\\]/g,'\\$&');
export function violation(ctx,prefs,spamCount) {
  if(ctx.owner||ctx.admin)return null;
  const text=normalize(ctx.text);
  if(prefs.antiInvite&&/https?:\/\/chat\.whatsapp\.com\//iu.test(text))return 'group invite links';
  if(prefs.antiLink&&/(?:https?:\/\/|\bwww\.)\S+/iu.test(text))return 'links';
  if(prefs.antiTag&&ctx.mentions.length>=10)return 'excessive tagging';
  if(prefs.antiMedia&&ctx.directMedia)return 'media';
  if(prefs.antiSpam&&spamCount>6)return 'message flooding';
  if(prefs.antiSwear&&prefs.bannedWords.some(w=>new RegExp('(?:^|[^\\p{L}\\p{N}])'+escapeRE(normalize(w))+'(?:$|[^\\p{L}\\p{N}])','u').test(text)))return 'the configured word filter';
  return null;
}
