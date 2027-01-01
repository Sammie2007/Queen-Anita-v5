# Sammie-MD

**Your WhatsApp companion — original, readable and self-hosted.**

Sammie-MD is an independently developed WhatsApp linked-device bot with a branded menu, private local pairing, modular commands, group controls, media conversion, games and RPG rewards, and optional AI. No Anita V5 payload, inherited users, access tokens, or third-party pairing service is used.

## Quick start — Linux, Windows, macOS or Android (Termux)

### Pair on your device

Set up your own copy of Sammie-MD. It runs on your device and can read and send WhatsApp messages as you. Only link an account you own, on a device you control. This uses the unofficial Baileys client. Review the source before linking.

**Android · first setup in Termux**

Open Termux in your home folder. Copy this block to install the prerequisites and launch the private browser form. Keep Termux open.

```sh
cd "$HOME" &&
pkg install git nodejs-lts ffmpeg &&
git clone --single-branch --branch security/clean-starter https://github.com/Sammie2007/Queen-Anita-v5.git Sammie-MD &&
cd Sammie-MD &&
npm ci --ignore-scripts &&
cp .env.example .env &&
npm run pair:web
```

**Already installed on your phone or computer?** Run `npm run pair:web` in your Sammie-MD folder while the bot is stopped. For a first install on a computer, follow the desktop setup below first.

1. Open the full private `http://127.0.0.1` link printed by your terminal on that same device. Keep the part after `#`.
2. Enter your own number with the country code, digits only. Tap **Generate pairing code**.
3. In WhatsApp, open **Linked devices → Link a device → Link with phone number instead**. Enter the code from your own form.
4. After connection, send `.menu` to yourself. Keep the process running. To resume later, run `npm start` in the same folder.

Never send anyone your pairing URL, code or session files. To revoke access, log out of that device under **Linked devices**.

### Desktop setup and requirements


You need Node.js **22.13+ (24 LTS recommended)**, npm, Git, an internet connection, and FFmpeg for media conversion. Baileys is an unofficial WhatsApp Web library, not an official WhatsApp API; use it only for your own authorized account and follow WhatsApp's terms. Linked-device protocol changes or account restrictions can interrupt service. Do not use it for unsolicited or bulk messaging.

```sh
git clone --branch security/clean-starter https://github.com/Sammie2007/Queen-Anita-v5.git Sammie-MD
cd Sammie-MD
npm ci --ignore-scripts
cp .env.example .env
npm test
npm run demo -- .menu
```

The demo is offline. On Termux, install Node.js and FFmpeg using the package manager before running the commands. On Windows, copy `.env.example` to `.env` manually and ensure FFmpeg is on PATH. The package lock pins the actual dependency resolution.

### 1. Pair your own account (once)

Choose one of two ways:

```sh
npm run pair
# OR
npm run pair:web
```

- **Terminal:** enter your own number, digits only with the country code (e.g. Nigeria's 234). Wait for a pairing code.
- **Private page:** open the temporary loopback URL printed in your terminal in a browser on the same device. Enter your own number, click Generate pairing code, and wait for the code. Keep the URL and code private.
- In the WhatsApp app, open Linked Devices, choose Link a Device, then the option to link using your phone number. Enter the code and approve the connection on your phone.
- Wait for the terminal to show that Sammie-MD is connected. The bot is now running. Restart later with `npm start`; the SQLite session is reused.

The pairing page is deliberately bound to `127.0.0.1`, protected by an ephemeral access token, and never published as a public pairing portal. WhatsApp creates the linking code; Sammie-MD does not create or bypass WhatsApp credentials. A temporary code is not a permanent session ID. Some accounts require passkey verification that the library cannot currently complete.

### 2. Use your bot

By default, only the linked account (and an explicitly configured additional owner number) plus individually allowed members in their designated groups can use normal commands. Send `.menu` in your own chat as a first test. The default prefix is a dot.

### Select who can use the bot in a group

Keep `.mode private` to restrict normal commands to the owner and individually approved group participants. The owner can use ordinary commands in groups where the bot has not been paused. In the desired group, tag exactly one current member with `.add @member`, or reply directly to their message with `.add`. The grant is local to that group, does not grant owner/admin powers, and survives restarts. Use `.allowed` to count individual grants (or tag/reply to check one person), and `.unallow` with a tag or reply to revoke one grant. Members who leave lose their grant when the departure event is received.

To let everyone use commands, explicitly send `.mode public` from the linked account; public access in a group requires an actual group admin to send `.group on`. Real group admins can send `.group off` to pause the bot for everyone, including the owner, and `.group on` to resume it. Admin-only commands require enabled group controls and actual admin privileges. Automatic group moderation requires public mode and individual opt-ins. Examples:

```text
.toggle welcome on
.toggle antilink on
.toggle antispam on
.setrules Be respectful and ask before sharing links.
.moderation
```

Anyone who wants their own separate Sammie-MD instance can send `.pair` in a direct chat for the clean project setup guide. The command does not request a phone number or WhatsApp linking code; run the actual pairing process privately on the intended device. There is no shared multi-account session store.

Notify members before enabling monitoring or automatic actions. The linked account must be a group admin for participant changes and message deletion. The bot never automatically removes people for a filter violation.

## Commands and features

In your linked account’s self-chat, `.menu` and `.menu all` show the entire registry grouped by category, with one command per line. ◇ means setup is needed, ○ marks group commands and △ marks group admin commands. Other chats only show permitted, configured commands. With the default dot prefix you can also use `#MENU` and other registered # commands in self-chat. Custom prefixes still take precedence.

Use `.menu index` for a short numbered index, `.menu 1` or `.menu sports` for a single section, `.menu owner 2` for a page of descriptions, `.find sticker` to search and `.help ping` for command details and aliases. See [media Space, status controls and Heretic](docs/media-and-heretic.md) and [expanded commands and provider setup](docs/command-expansion.md) for the newer commands, optional model routes, and exact limitations.

| Category | Commands |
| --- | --- |
| Essentials | menu/help, ping, about, owner, pair, uptime/runtime, echo, time, countdown, filesize, calc, choose, poll, afk, back, forgetme |
| Owner | mode, settings, autoview, autoreact, add/allow, unallow/revokeaccess, allowed, join, leave/left |
| Group | group, toggle, moderation, setrules, rules, badwords, groupinfo/ginfo, listrequest, kick/remove, promote, demote, open/unmute, close/mute, lock, unlock, setname, setdesc, invite, revokeinvite/revoke, warn, warnings, resetwarn, delete |
| Games | dice/roll, coin/flip, rps, quiz, math, answer, ttt/tictactoe, move, cancelgame |
| RPG | profile/balance/wallet, daily, work, hunt, shop, buy, heal, inventory, register, unregister, rank/level, leaderboard, adopt, pet, feedpet, trainpet, clan, clans |
| Media | sticker/s, image/toimage, audio/toaudio, voice, compress, tovideo, bass, deep, fast, slow, nightcore, reverse, robot, smooth, chipmunk, crunch, normalize, hd, grayscale, brighten, blur, download, react, save |
| AI | ai, translate, summarize, rewrite |

Virtual coins and inventory have no monetary value. Games run locally.

New game examples: `.math medium`, `.rank`, `.register GameName` (opt into displaying nickname/XP in current-group rankings), `.adopt cat`, `.trainpet`, and `.clan create Sky` in a group. Other players can join it with `.clan join Sky`, inspect it with `.clan status`, earn shared XP with `.clan mission`, or leave with `.clan leave`. Names and memberships are voluntary; `.unregister` opts out of rankings.

### Media and AI

- Send an image with `.sticker` in the caption, or reply to an ordinary image/video with `.sticker` to make a still WebP sticker. Reply with `.image` to make a PNG, `.audio` for MP3, `.voice` for Opus, or `.compress` for a short MP4. Use media you have rights to process; FFmpeg is local. View-once media and deleted content are not recovered. Videos/audio are duration- and size-bounded; some formats may not be supported.
- Reply to your ordinary audio/video with `.bass`, `.fast`, `.slow`, `.nightcore`, `.deep`, `.reverse`, `.robot` or other listed effects. Effects operate locally on up to 30 seconds of input and use limited audio levels. Image effects include `.hd` (sharpen/upscale, not AI restoration), `.grayscale`, `.brighten`, and `.blur`. `.tovideo` converts an ordinary still image or supported sticker/video to a short MP4. Animated WebP depends on the installed decoder.
- For direct authorized images or PDFs only, set `DOWNLOAD_HOSTS` to exact trusted hostnames. Redirects, arbitrary/private-network hosts, archives and executables are blocked. Downloaded files are sent back without retaining them. This is not a social media scraper or a protected-content downloader.
- AI is off by default. To use an OpenAI-compatible provider, set `AI_ENDPOINT` (the full HTTPS chat-completions endpoint of your chosen provider), `AI_API_KEY` and `AI_MODEL` in your local environment. Only explicit command text is sent — not chat history, sessions or contacts. Tell group users that their AI prompts go to the configured provider. Do not share private data with AI commands. To host your own private Gradio model Space, see [Sammie-AI setup](docs/hugging-face-ai.md).
- Set `ANTI_CALL=true` to decline incoming direct call offers; `AUTO_READ=true` to mark incoming commands read; `AUTO_TYPING=true` for typing indicators. All are disabled by default. Group auto-react and auto-sticker are separately opt-in.
- In your own chat, `.autoview on` enables automatic viewing of new ordinary statuses delivered while the bot runs; `.autoview off` disables it. WhatsApp's read-receipt privacy settings are respected. Status content is not downloaded or archived. Separately enable limited status hearts with `.autostatusreact on` if desired.
- Recognized, permitted owner and individually allowed group-member commands get a ✅ reaction on the original command message by default. Use `.autoreact off` to disable or `.autoreact on` to re-enable it; `.settings` shows both automation switches. They persist in your local data directory; no new pairing is needed on update.
- Within your own self-chat, attach an ordinary image/video/audio file with a `.save` caption or reply to ordinary media with `.save` to get a copy as a file. Only save material you have permission to keep. View-once, deleted and disappearing messages are not saved.

## Branding

Edit `.env` to set your bot's name, owner name, command prefix (`BOT_PREFIX`) and time zone. If you used the older `PREFIX` setting, rename it to `BOT_PREFIX` to avoid a conflict with Termux's system variable. The owner can also change the runtime name and prefix with `.setbotname` and `.setprefix`; these persist locally and override .env values for command handling. The local pairing page automatically uses your environment-configured bot name and has its own editable design in `public/`. The menu is generated from the registered commands, not a hardcoded copy of Anita's menu.

## Run on a VPS or Docker

Install locally on a Linux VPS and keep Node and the bot running with your own service manager, or build the provided container:

```sh
docker build -t sammie-md .
docker volume create sammie-data
docker run --rm -it --env-file .env -v sammie-data:/app/data sammie-md npm run pair:once
# Once the private pairing process exits, run in background:
docker run -d --name sammie-md --restart unless-stopped --env-file .env -v sammie-data:/app/data sammie-md
```

The Docker pairing command is interactive and exits after the session is saved; use it instead of exposing the loopback page. The container default command runs a private cloud supervisor that waits for a linked session without exposing an HTTP port. For managed hosting and authenticated terminal pairing, see [cloud deployment](docs/cloud-deployment.md). Keep `DATA_DIR=/app/data` (or the default) in the container. Never mount the legacy Anita archive or session material. Use one process per session. Stop with Ctrl+C or `docker stop sammie-md`. If an unclean crash leaves `data/bot.lock`, **verify no bot process is running** before removing just that lock. To unlink, remove the linked device in WhatsApp, stop the bot, and move your local `data/auth.db` plus associated SQLite sidecars to a secure backup or remove them before pairing again. Never share auth data.

## Validation and limitations

- The npm package is pinned to `@whiskeysockets/baileys@7.3.1` and a resolved lockfile. See [Baileys documentation](https://baileys.wiki/).
- Automated tests cover permissions, bot commands, mock socket events, pairing controller, real loopback pairing page authorization, local SQLite SDK initialization, IP/URL validation, and real FFmpeg image/sticker conversion.
- A live WhatsApp session and real account pairing have **not** been tested here; the first pairing requires your own phone and approval. AI live providers and live group actions are also not verified against WhatsApp.
- Anita's hidden remote command payload could not be reviewed. Feature parity is based on the accessible code/configuration categories, not a verified list of all original commands. This implementation intentionally excludes deleted/view-once recovery, covert monitoring, bulk unsolicited messaging, invasive contact scraping, arbitrary code or shell commands, and unlicensed media scraping. Automatic status viewing is opt-in; no automated NSFW classifier, or external social-platform downloader is implemented.

Read the [cloud deployment guide](docs/cloud-deployment.md), [legacy V5 execution audit](docs/anita-loader-audit.md), [V4 static audit and compatibility matrix](docs/anita-v4-audit.md), [feature coverage](docs/feature-coverage.md), and [security notes](docs/security.md). The historical public ZIP on the previous default branch still needs separate credential revocation and privacy cleanup; deleting it at this branch's tip does not erase Git history.

License: Apache-2.0 for the newly implemented project. Third-party libraries retain their own licenses.


## Live scores and public lookups

- `.livesports` lists today's football scoreboard with live matches first. Try `.livesports epl`, `.livesports nba`, `.livesports epl Chelsea`, `.leagues`, `.fixtures epl tomorrow`, `.results epl`, `.table epl` or `.sportsnews`. Use YYYY-MM-DD for a date. Match times use the bot time zone. The board shows the provider's selected games and can lag. ESPN's [community-documented endpoints](https://github.com/withqwerty/football-docs/blob/main/docs/espn/api-access.md) are unofficial and can change. A scoreboard is cached for up to 30 seconds.
- `.menu explore` lists film, series, song, album, podcast, book, classic literature, currency, holiday, capital, vocabulary, air quality, forecast, recipe, Pokémon, GitHub and npm lookups. Try `.movie Inception`, `.book Things Fall Apart`, `.fx 100 USD NGN`, `.holidays NG`, `.forecast Lagos` and `.repos open-meteo`.
- Public services receive the lookup term or location. Never include secrets. Music commands only provide metadata and links. Providers can rate-limit requests. No new API keys are needed. Weather data comes from [Open-Meteo](https://open-meteo.com/) and air quality data from CAMS via Open-Meteo. Review provider terms before commercial use.

### SportyBet Nigeria · self-chat only · 18+

Open `.sporty` for help. The bot handles anonymous reservations only. It never requests a betting login, accepts a stake or places a wager. Booking codes may be shared by anyone who knows them. Prices and availability can change.

- `.codes` searches public listings from SharpPunter, SureCodes24 and SportPremi. Up to 12 unique results, with checks for the first three. Source pages are cached for two minutes. No predictions or guarantees.
- Paste text after `.codes` or reply to an ordinary message with `.codes` to extract candidate codes locally. The bot does not follow pasted links, scan chats in the background or send the original message to the provider.
- `.checkcode CODE` checks an NG code, ten picks per page. Use `.checkcode CODE page 2` for more.
- `.sbmatches` lists upcoming football matches in Lagos time. Use `.sbmatches page 2` or `.sbmatches Arsenal` (team or league filter across up to 150 upcoming fixtures). Use the displayed IDs within ten minutes.
- `.sbbook ID:1 ID:X` previews your choices. Use a different ID for each match. Options include 1, X, 2, 1X, 12, X2, GG, NG and goal totals such as O2.5 or U2.5.
- `.sbrebook CODE 1,3` previews only the first and third rows of an existing code. Omit row numbers for the full slip. Limit 20 selections, one per match.
- Review the teams, times, selections and prices. Send the exact `.sbbook confirm` command in the preview within two minutes or use `.sbbook cancel`. A new preview replaces the previous one. A restart clears all previews.

The [SportyBet Nigeria website](https://www.sportybet.com/ng/) uses undocumented endpoints for fixtures and sharing. Their availability and schemas may change. Only the explicit confirmation sends a selection list to the anonymous share endpoint. The bot refreshes selections first and declines to display a code for an incomplete or mismatched response. It does not retry a submission when the response is uncertain.

#### Sammie-AI football preview

Use `.aibook` (default up to two picks), `.aibook 1` or `.aibook 2 epl` in the owner's self-chat. Aliases are `.sportyai` and `.sbai`. Use `.aibook help` for the league filters. This requires the existing private Hugging Face Gradio chat configuration. No fallback to a different provider.

The command samples up to six upcoming matches from the first three fixture batches and up to four supported leagues. It skips matches starting within 15 minutes. It uses completed Premier League results or matching ESPN season tables, with ESPN recent form as a fallback. If no team data matches, it labels the comparison as market prices only and requires all three match result prices. It sends only team names, season totals or recent form, available markets, prices and the requested count to the configured Space. Premier League totals are computed from completed matches and exclude administrative points adjustments. Season averages are descriptive. They do not account for injuries, lineups, recent form or home/away splits.

Sammie-AI can pass or choose one listed outcome per match, up to three matches. The bot computes the displayed statistics itself and rejects unsupported output. It refreshes the selections before the preview and again on confirmation. Use the exact `.sbbook confirm` command shown in the preview within two minutes to request a non-staking code, or `.sbbook cancel`. No selection guarantees a result.
