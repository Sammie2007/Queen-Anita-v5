import path from 'node:path';
import { mediaSpaceConfig } from './services/gradio-media.js';
import {readRoutes,textModels,imageModels} from './services/providers.js';
const flag = v => String(v || '').toLowerCase() === 'true';
export function normalizePhone(value = '') {
  const number = String(value).trim();
  if (!/^[1-9]\d{6,14}$/.test(number)) throw new Error('Enter a country code and 7–15 digits, without + or spaces.');
  return number;
}
export function readConfig(env = process.env) {
  const name = String(env.BOT_NAME || 'Sammie-MD').trim();
  const ownerName = String(env.OWNER_NAME || 'Sammie').trim();
  // Termux and other tools use PREFIX for their installation directory.
  const legacyPrefix = env.PREFIX && !path.isAbsolute(env.PREFIX) ? env.PREFIX : undefined;
  const prefix = String(env.BOT_PREFIX || legacyPrefix || '.');
  if (!name || name.length > 60 || !ownerName || ownerName.length > 60) throw new Error('Names must contain 1–60 characters.');
  if (!/^[^\s\w]{1,3}$/u.test(prefix)) throw new Error('BOT_PREFIX must be 1–3 non-alphanumeric, non-space characters.');
  const ownerNumber = env.OWNER_NUMBER ? normalizePhone(env.OWNER_NUMBER) : '';
  const mode = env.BOT_MODE || 'private';
  if (!['private','public'].includes(mode)) throw new Error('BOT_MODE must be private or public.');
  const timeZone = env.TIME_ZONE || 'Africa/Lagos';
  new Intl.DateTimeFormat('en', { timeZone });
  const mediaMb = Number(env.MAX_MEDIA_MB || 12), pairPort = Number(env.PAIR_PORT || 8765);
  if (!Number.isInteger(mediaMb) || mediaMb < 1 || mediaMb > 32) throw new Error('MAX_MEDIA_MB must be 1–32.');
  if (!Number.isInteger(pairPort) || pairPort < 1024 || pairPort > 65535) throw new Error('PAIR_PORT must be 1024–65535.');
  const aiProvider = env.AI_PROVIDER || 'openai';
  if (!['openai','gradio'].includes(aiProvider)) throw new Error('AI_PROVIDER must be openai or gradio.');
  let aiEndpoint = null;
  if (env.AI_ENDPOINT) {
    aiEndpoint = new URL(env.AI_ENDPOINT);
    if (aiEndpoint.protocol !== 'https:' || aiEndpoint.username || aiEndpoint.password || aiEndpoint.hash) throw new Error('AI_ENDPOINT must be an HTTPS URL without credentials or fragments.');
  }
  if (aiProvider === 'gradio' && aiEndpoint && (
    !/^[a-z0-9-]+\.hf\.space$/i.test(aiEndpoint.hostname) || aiEndpoint.port || aiEndpoint.search ||
    !/^\/(?:gradio_api\/)?call\/chat$/.test(aiEndpoint.pathname)
  )) throw new Error('Gradio AI_ENDPOINT must be a private Space HTTPS /gradio_api/call/chat or /call/chat URL.');
  const downloadHosts = (env.DOWNLOAD_HOSTS || '').split(',').map(x => x.trim().toLowerCase()).filter(Boolean);
  if (downloadHosts.some(x => !/^(?:[a-z0-9-]+\.)+[a-z]{2,63}$/.test(x))) throw new Error('DOWNLOAD_HOSTS must be exact HTTPS hostnames.');
  return Object.freeze({ name, ownerName, prefix, ownerNumber, mode, timeZone,
    dataDir: path.resolve(env.DATA_DIR || './data'), pairPort, aiProvider, aiEndpoint: aiEndpoint?.href,
    aiKey: env.AI_API_KEY || '', aiModel: env.AI_MODEL || '', downloadHosts,
    mediaSpace:mediaSpaceConfig(env),
    aiRoutes:readRoutes(env,'AI_ROUTES_JSON',[...textModels,'vision']),imageRoutes:readRoutes(env,'IMAGE_ROUTES_JSON',['text2img',...imageModels]),
    antiCall: flag(env.ANTI_CALL), autoRead: flag(env.AUTO_READ), autoTyping: flag(env.AUTO_TYPING),
    autoViewStatus: flag(env.AUTO_VIEW_STATUS), autoStatusReact:flag(env.AUTO_STATUS_REACT), commandReact: env.COMMAND_REACT===undefined || flag(env.COMMAND_REACT),
    ffmpeg: env.FFMPEG || 'ffmpeg', maxMedia: mediaMb * 1024 * 1024 });
}
