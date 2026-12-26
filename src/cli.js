import { createBot } from './bot.js';
import { readConfig } from './config.js';

const config = readConfig(process.env);
const bot = createBot(config);
const input = process.argv.slice(2).join(' ') || config.prefix + 'help';
const output = bot.handle({ text: input, senderId: 'local-cli' });
if (output !== null) console.log(output);
