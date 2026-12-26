import { mkdir, readFile, writeFile, rename, chmod } from 'node:fs/promises';
import { createHmac, randomBytes } from 'node:crypto';
import path from 'node:path';

const initial = () => ({ version: 1, salt: randomBytes(32).toString('hex'), mode: null, automation: {}, groups: {}, players: {}, afk: {}, warnings: {} });
// Old version-1 state files have no automation property; preserve them as-is until a setting is changed.
export function accountPrefs(store,config){
  const saved=store.read(s=>s.automation)||{};
  return {
    autoViewStatus: typeof saved.autoViewStatus==='boolean'?saved.autoViewStatus:config.autoViewStatus===true,
    commandReact: typeof saved.commandReact==='boolean'?saved.commandReact:config.commandReact!==false
  };
}
export const defaults = Object.freeze({ enabled: false, welcome: false, goodbye: false, antiLink: false, antiInvite: false, antiSpam: false, antiTag: false, antiMedia: false, antiSwear: false, autoReact: false, autoSticker: false, rules: '', bannedWords: [] });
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
  return { key, read: fn => clone(fn(state)), update,
    group: id => ({ ...clone(defaults), ...(clone(state.groups[key('group',id)] || {})) }),
    async setGroup(id, patch) {
      return update(s => { const k=key('group',id); s.groups[k] = { ...defaults, ...(s.groups[k] || {}), ...patch }; return s.groups[k]; });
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
        if(groupId){delete s.afk[key('afk',groupId,id)];delete s.warnings[key('warn',groupId,id)];}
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
