export function normalizeJid(value) {
  if (typeof value !== 'string') return '';
  const match = /^([0-9]+)(?::\d+)?@(s\.whatsapp\.net|lid)$/.exec(value);
  return match ? match[1]+'@'+match[2] : '';
}
export const isUser = jid => Boolean(normalizeJid(jid));
export const isGroup = jid => typeof jid === 'string' && /^\d+(?:-\d+)?@g\.us$/.test(jid);
export function identities(...values) { return [...new Set(values.map(normalizeJid).filter(Boolean))]; }
export function matches(left, right) { return left.some(x=>right.includes(x)); }
export function participantIds(p = {}) { return identities(p.id, p.lid, p.phoneNumber, p.pn, p.jid); }
export function findParticipant(participants = [], ids = []) { return participants.find(p => matches(participantIds(p), ids)); }
export function isAdmin(p) { return p?.admin === 'admin' || p?.admin === 'superadmin' || p?.isAdmin === true || p?.isSuperAdmin === true; }
export function senderIds(key, ownIds) {
  if (key.fromMe) return ownIds;
  return isGroup(key.remoteJid) ? identities(key.participant, key.participantAlt) : identities(key.remoteJid, key.remoteJidAlt);
}
export function identify(key, ownIds, config) {
  const ids = senderIds(key, ownIds);
  const ownerIds = [...ownIds, ...(config.ownerNumber ? [config.ownerNumber+'@s.whatsapp.net'] : [])];
  return { ids, id: ids.find(x => x.endsWith('@lid')) || ids[0], owner: !!key.fromMe || matches(ids,ownerIds), ownIds };
}
