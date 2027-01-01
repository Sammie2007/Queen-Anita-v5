import { registerCore } from './core.js';
import { registerSporty } from './sporty.js';
import { registerGroup } from './group.js';
import { registerFun } from './fun.js';
import { registerMedia } from './media.js';
import { registerAI } from './ai.js';
import { registerRpg } from './rpg.js';
import { registerExtras } from './extras.js';
import { registerSearch } from './search.js';
import { registerAdvanced } from './advanced.js';
import { registerMediaCloud } from './media-cloud.js';
import { registerProviderRoutes } from './provider-routes.js';

export function createRegistry() {
  const registry = new Map();
  const canonical = [];
  const add = ({ name, aliases = [], category, description, role = 'any', handler, enabled }) => {
    const entry = Object.freeze({ name, aliases, category, description, role, handler, enabled });
    for (const key of [name,...aliases]) { if (registry.has(key)) throw Error('Duplicate command: '+key); registry.set(key,entry); }
    canonical.push(entry);
  };
  for (const register of [registerCore,registerGroup,registerFun,registerRpg,registerMedia,registerAI,registerExtras,registerSearch,registerProviderRoutes,registerMediaCloud,registerAdvanced]) register(add);
  registerSporty(add);
  return { registry, canonical };
}
