# Feature coverage
Sammie-MD implements original equivalents for the accessible Anita V5 configuration and helper categories. The remote executable payload was unavailable, so no exact list of its commands can be guaranteed.

| Category | Implementation |
| --- | --- |
| Pairing and session | Own local pairing CLI and protected loopback web panel, official linking confirmation, local SQLite auth file, reconnect provided by Baileys; .pair provides private self-hosting instructions, never a remotely issued code |
| Identity and branding | Configurable bot/owner name, prefix, timezone, generated menu |
| Owner settings | Owner-only mode/settings and group-local individual command grants/revocation; optional additional owner number; private by default |
| Administration | Enable per group, kick/promote/demote targeted member, open/close/lock/unlock group, name/description, revoke/current invite, group info, aggregate pending requests, delete quoted message; owner can join by invite or confirm leaving current group |
| Moderation | Opt-in link/invite/spam/mass-tag/media/word filters; warnings and reset; admin exemption and fresh privileges for administrative commands |
| Group automations | Welcome/goodbye, optional auto reactions, optional image-to-sticker, user-set AFK and group away notification |
| Account automations | Opt-in call rejection, read receipts, typing on commands, new status views; owner command reaction acknowledgments |
| Stickers, audio and media | Local bounded FFmpeg conversion, preset audio/image effects, short video, safe direct allowlisted JPEG/PNG/WebP/PDF fetch, manual reactions, owner-only ordinary media saving in self-chat |
| Utility | Echo, calculation, choose, date/time, countdown, reported file size, poll, uptime, owner/name, menu |
| AI | Optional explicit prompt chat, translation, summarization, rewriting with operator-configured compatible HTTPS API |
| Games | Dice, coin, rock-paper-scissors, trivia and arithmetic quizzes, tic-tac-toe |
| RPG / economy | Virtual profile, claim daily, work, hunt, buy/use items, inventory, health, XP, opt-in nickname and leaderboard, virtual pets, group-local clans and missions |
| Persistence | Local atomic JSON settings/profile state, keyed hashes for identifiers, SQLite auth, in-memory retry cache for own recent messages |

Not implemented: remote payload compatibility, arbitrary third-party plugins, public multi-account pairing, automatic status reactions, anti-delete recovery, view-once bypass, NSFW recognition, no-consent contact export, bulk messages/tags, social/video/audio platform scraping, APK downloads, exact menu artwork, original third-party APIs, gambling/real money. These are either unverified, explicitly excluded for privacy/safety, specialized services needing separate consent/API access, or not necessary for the independent foundation.

The first live linking and device-specific behavior must be tested by the account owner before production deployment.
