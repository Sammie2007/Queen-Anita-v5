# Expanded Sammie-MD commands

**Newer update:** [media Space and Heretic profiles](media-and-heretic.md) now adds real private media APIs and several SDK-supported status/article tools. Its coverage section supersedes the older gaps below.

This expansion is independently implemented from the user-supplied list of command names, not an import of any obfuscated Anita payload or API credentials. The live menu counts actual registered handlers separately from those available to your account. Aliases are not fake additional features. Start with `.menu`, `.menu tools`, `.menu fun`, `.menu search`, `.menu owner`, or `.providers`.

## Ready without API keys

- Local fun: joke, meme (text), quote, fact, catfact, dogfact, bored, pickup, roast (generic jokes), ship (fictional game), rate, flip, dice, truth, dare, wsg, wyr, hangman, daily, balance, emojify, fancy.
- Text tools: calc, reverse (text or audio), upper, lower, wordcount, b64encode, b64decode, ip (validation only), gitclone (prints a reviewed command; never executes Git).
- Runtime: alive, botinfo, profile (virtual game profile), jid (self-chat only), date, time, runtime, settings/botsettings, public/private, autoread, autotype, autoreact, autoviewstatus, anticall, setprefix, setbotname, setstatus (profile About), memory, osinfo, listbots (current instance).
- Group: members/admins counts, adminbadge, groupinfo, kick/kickmeta, add (grant command access), promote/demote, open/close, lock/unlock, subject, desc, link/revoke, warn/warnings/clearwarn, leave, tagall/everyone/tagadmins (visible, confirmed, admin-only, maximum 30 recipients with a 10-minute cooldown). Existing access controls remain in place.
- Notes: store, storelist, storeclear are owner self-chat text notes, not harvested status archives. They are stored inside the local private data directory, not encrypted separately. Do not store passwords or secrets. Status reports the bot's online mode.
- Media: sticker, saudio (extract audio from your own media), toimg, ttmp3 (local audio conversion, not TikTok scraping), hdvideo (local FFmpeg sharpening/upscale, not ML), text quotecard/welcomecard. QR and OCR require separate local executables `qrencode` and `tesseract` (English language data) on PATH. OCR is local, does not upload the image. Use media you have permission to process.

## Actual public data APIs, no key required for the configured endpoints

- weather: Open-Meteo geocoding and current weather (free for personal/non-commercial use; [documentation](https://open-meteo.com/en/docs)).
- github: public GitHub repository metadata ([documentation](https://docs.github.com/en/rest/repos/repos#get-a-repository)).
- npm: npm registry version metadata ([documentation](https://github.com/npm/registry/blob/main/docs/REGISTRY-API.md)).
- wiki: Wikipedia article introduction ([MediaWiki TextExtracts](https://www.mediawiki.org/wiki/Extension:TextExtracts)).
- define: [Free Dictionary API](https://dictionaryapi.dev/).
- anime: [Jikan's public anime search](https://docs.api.jikan.moe/).
- technews: [Hacker News Algolia search](https://hn.algolia.com/api).
- google, ytsearch, pinterest, movie, livesports, play, video, spotify, lyrics are search links, **not in-chat downloads or live scraped result feeds**. pinstalk/scloudstalk/robloxstalk link to public profiles or public username search, without tracking or scraping.

Requests are explicitly triggered, capped, HTTPS-only, no redirects, no auth credentials, and send only the query needed for the task. Live services can change, impose limits or be unavailable. External response handling is validated with mock responses in tests, not a guarantee of real-time availability.

## AI and generation: configurable, not included free by magic

Your current `.ai` remains unchanged. When its configured model ID includes Gemma, `.gemma` uses that same private Gradio model. `.providers` shows configured routes, not secrets. Separate text-model commands (nova, anonymous, GPT, ChatGPT, GPT5, Gemini, Gemma, DeepSeek, Claude, Grok, Llama, Qwen, Kimi, Blackbox) are real optional route handlers: the owner must configure a compatible, authorized API and exact model. Matching existing text model family IDs can also use the already configured default endpoint. No alias pretends to be a different provider. Vision needs an actual image-capable chat endpoint and explicitly authorized image and prompt. See the examples in .env.example.

Many requested image model names have opt-in independent handlers. To enable normal `.text2img` / `.imagine` / `.diffusion`, configure an OpenAI-compatible images generation endpoint returning inline base64 PNG/JPEG/WebP. Set the exact real model and environment name for its API key. Each named route can be configured separately. We do not fetch arbitrary model-returned URLs. This does not automatically supply a subscription, API credentials, a GPU, or model access. Provider quotas and terms apply. No image API is enabled by default. Be careful before enabling paid routes in public mode.

```dotenv
# Examples ONLY; replace placeholders with your own known provider details.
AI_ROUTES_JSON='{"qwen":{"endpoint":"https://your-provider.example/v1/chat/completions","model":"your-qwen-id","keyEnv":"QWEN_API_KEY"},"vision":{"endpoint":"https://your-provider.example/v1/chat/completions","model":"your-vision-id","keyEnv":"VISION_API_KEY"}}'
IMAGE_ROUTES_JSON='{"text2img":{"endpoint":"https://your-provider.example/v1/images/generations","model":"your-image-id","keyEnv":"IMAGE_API_KEY"}}'
```

Set the referenced API key environment variables privately in your own .env. Do not overwrite working AI variables or share tokens in chat. Configuration examples deliberately use placeholder URLs because no authorized image or extra text API credentials have been supplied.

## Remaining gaps

Not all requested list entries are implemented. AI video (`txt2vid`, Wan, `image2video`, `i2v`), image editing (`removebg`, Remini, `toanime`, Qwen edit, Flux Fill, SeaDance), transcription, URL shortening, web screenshots, and integrations requiring real external services are not yet connected. Use existing local `.hd` and `.hdvideo` for basic enhancement. Dedicated WhatsApp client theming, extra Meta-specific actions, group status/channel/news posting, labels, status audience settings, and automated status reactions need SDK-supported implementations and explicit audience/permission controls. The bot does not offer deleted-message or view-once recovery, private tracking, hidden mass mentions, adult-site downloads, account linking codes for other people, or protected media extraction from Spotify/YouTube/social sites. Direct authorized image/PDF downloads are separately supported through allowlisted hosts; social downloads are not claimed.

## Update while retaining the existing paired account

Stop the currently running bot with Ctrl+C, then:

```sh
cd ~/Sammie-MD && git pull --ff-only && npm test && npm start
```

Keep .env, data/auth.db, data/auth.ready, and data/state.json. Do not run pair again for a routine update. No dependency changes are needed for the core expansion.
