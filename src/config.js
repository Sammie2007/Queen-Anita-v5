export function readConfig(env = {}) {
  const name = String(env.BOT_NAME || 'Sammie-MD').trim();
  const prefix = String(env.PREFIX || '.');
  if (!name || name.length > 60) throw new Error('BOT_NAME must contain 1–60 characters.');
  if (!/^[^\s\w]{1,3}$/u.test(prefix)) {
    throw new Error('PREFIX must contain 1–3 non-alphanumeric, non-space characters.');
  }
  return Object.freeze({ name, prefix, ownerId: String(env.OWNER_ID || '').trim() });
}
