import { readConfig } from './config.js';

export function createBot(config = readConfig()) {
  const commands = new Map();
  const register = (name, description, run, ownerOnly = false) => {
    commands.set(name, { description, run, ownerOnly });
  };

  register('help', 'Show available commands', ({ isOwner }) => {
    const visible = [...commands].filter(([, c]) => !c.ownerOnly || isOwner);
    return [config.name + ' — offline command engine', ...visible.map(([name, c]) =>
      config.prefix + name + ' — ' + c.description)].join('\n');
  });
  register('ping', 'Check the command engine', () => 'Pong!');
  register('echo', 'Repeat text', ({ args }) => args ? args.slice(0, 500) : 'Usage: ' + config.prefix + 'echo <text>');
  register('settings', 'View bot settings (owner only)', () =>
    'Name: ' + config.name + '\nPrefix: ' + config.prefix + '\nTransport: offline', true);

  function handle({ text, senderId } = {}) {
    if (typeof text !== 'string' || text.length > 4000 || !text.startsWith(config.prefix)) return null;
    const body = text.slice(config.prefix.length).trim();
    if (!body) return null;
    const match = /^([^\s]+)(?:\s+([\s\S]*))?$/u.exec(body);
    if (!match) return null;
    const [, raw, args = ''] = match;
    const command = commands.get(raw.toLowerCase());
    if (!command) return 'Unknown command. Use ' + config.prefix + 'help.';
    const isOwner = Boolean(config.ownerId && typeof senderId === 'string' && senderId === config.ownerId);
    if (command.ownerOnly && !isOwner) return 'This command is restricted to the owner.';
    return command.run({ args, isOwner });
  }

  return Object.freeze({ handle });
}
