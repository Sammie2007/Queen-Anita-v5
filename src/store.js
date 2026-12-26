import { mkdir, readFile, writeFile, rename, chmod } from 'node:fs/promises';
import { createHmac, randomBytes } from 'node:crypto';
import path from 'node:path';

const initial = () => ({ version: 1, salt: randomBytes(32).toString('hex'), mode: null, automation: {}, groups: {}, players: {}, afk: {}, warnings: {} });
// Old version-1 state files have no automation property; preserve them as-is until a setting is changed.
export function accountPrefs(store,config){
  const saved=store.read(s=>s.automation)||{};
  return {
    autoRead: typeof saved.autoRead==='boolean'?saved.autoRead:config.autoRead===true,
    autoTyping: typeof saved.autoTyping==='boolean'?saved.autoTyping:config.autoTyping===true,
    antiCall: typeof saved.antiCall==='boolean'?saved.antiCall:config.antiCall===true,
    autoStatusReact: typeof saved.autoStatusReact==='boolean'?saved.autoStatusReact:config.autoStatusReact===true,
    autoViewStatus: typeof saved.autoViewStatus==='boolean'?saved.autoViewStatus:config.autoViewStatus===true,
    commandReact: typeof saved.commandReact==='boolean'?saved.commandReact:config.commandReact!==false
  };
}
export const defaults = Object.freeze({ enabled: false, commandsPaused: false, memberGrants: [], welcome: false, goodbye: false, antiLink: false, antiInvite: false, antiSpam: false, antiTag: false, antiMedia: false, antiSwear: false, autoReact: false, autoSticker: false, rules: '', bannedWords: [] });
const clone = value => structuredClone(value);
export function memoryStore() { return makeStore(initial(), async () => {}); }
function makeStore(state, flush) {
  let queue = Promise.resolve();
  function update(fn) {
    const work = queue.then(async () => {
      const next = clone(state);
      const result = fn(next);
      await flush(next);
      state = next;
      return clone(result);
    });
    queue = work.catch(() => {});
    return work;
  }
  const key = (...parts) => createHmac('sha256', state.salt).update(JSON.stringify(parts)).digest('hex');
  const grantKeys=(groupId,ids)=>[...new Set(ids.filter(Boolean).map(id=>key('access',groupId,id)))];
  const overlaps=(a,b)=>a.some(x=>b.includes(x));
  const grants=(s,groupId)=>s.groups[key('group',groupId)]?.memberGrants||[];
  return { key, read: fn => clone(fn(state)), update,
    group: id => {
      const saved=clone(state.groups[key('group',id)]||{});
      // Existing groups explicitly disabled before access grants remain paused.
      return {...clone(defaults),...saved,commandsPaused:saved.commandsPaused??(saved.enabled===false)};
    },
    async setGroup(id, patch) {
      return update(s => { const k=key('group',id); s.groups[k] = { ...defaults, ...(s.groups[k] || {}), ...patch }; return s.groups[k]; });
    },
    hasGroupAccess(groupId,ids) {
      const keys=grantKeys(groupId,ids);
      return keys.length>0&&grants(state,groupId).some(g=>overlaps(g,keys));
    },
    async setGroupAccess(groupId,ids,enabled) {
      const keys=grantKeys(groupId,ids);
      if(!keys.length)return 'invalid';
      return update(s=>{
        const k=key('group',groupId),previous=grants(s,groupId);
        const found=previous.filter(g=>overlaps(g,keys)),rest=previous.filter(g=>!overlaps(g,keys));
        if(enabled&&!found.length&&rest.length>=50)return 'limit';
        if(!enabled&&!found.length)return 'absent';
        // Store only group-specific, keyed hashes of service-verified identities.
        const next=enabled?[...rest,[...new Set([...keys,...found.flat()])]]:rest;
        s.groups[k]={...defaults,...(s.groups[k]||{}),memberGrants:next};
        return enabled?'granted':'removed';
      });
    },
    async removeClanMembership(groupId,ids){
      const clanKey=key('clan-group',groupId),members=ids.map(id=>key('clan-member',groupId,id));
      if(!state.clans?.[clanKey]?.some(c=>members.some(k=>Object.hasOwn(c.members,k))))return;
      await update(s=>{
        const list=s.clans?.[clanKey]||[];
        for(const clan of list)for(const member of members)delete clan.members[member];
        s.clans[clanKey]=list.filter(clan=>Object.keys(clan.members).length);
      });
    },
    async player(id, fn) {
      return update(s => {
        const k=key('player',id);
        const p=s.players[k] ||= { coins: 0, xp: 0, health: 100, items: {}, daily: 0, work: 0, hunt: 0 };
        return fn(p);
      });
    },
    async forget(id, groupId) {
      return update(s => {
        delete s.players[key('player',id)];
        // Erase AFK and warnings for this chat; records in other groups need that group's identifier.
        if(groupId){
          delete s.afk[key('afk',groupId,id)];delete s.warnings[key('warn',groupId,id)];
          const clanKey=key('clan-group',groupId),memberKey=key('clan-member',groupId,id);
          if(s.clans?.[clanKey]){
            for(const clan of s.clans[clanKey])delete clan.members[memberKey];
            s.clans[clanKey]=s.clans[clanKey].filter(clan=>Object.keys(clan.members).length);
          }
        }
        return true;
      });
    }
  };
}
export async function openStore(dir) {
  await mkdir(dir, { recursive: true, mode: 0o700 });
  await chmod(dir, 0o700);
  const file = path.join(dir, 'state.json');
  let state;
  try {
    state = JSON.parse(await readFile(file,'utf8'));
    if (state.version !== 1 || !/^[0-9a-f]{64}$/.test(state.salt) || !state.groups || !state.players || !state.afk || !state.warnings) throw new Error('Invalid state file; restore a backup.');
    await chmod(file, 0o600);
  } catch (err) { if (err.code !== 'ENOENT') throw err; state=initial(); }
  return makeStore(state, async data => {
    const temp=path.join(dir,'state.'+randomBytes(8).toString('hex')+'.tmp');
    await writeFile(temp, JSON.stringify(data), { mode: 0o600, flag:'wx' });
    await rename(temp,file);
  });
}

export function effectiveConfig(store,config){
  const saved=store.read(s=>s.branding)||{};
  return {...config,...accountPrefs(store,config),name:typeof saved.name==='string'&&saved.name.length>=1&&saved.name.length<=60?saved.name:config.name,prefix:typeof saved.prefix==='string'&&/^[^\s\w]{1,3}$/u.test(saved.prefix)?saved.prefix:config.prefix};
}
