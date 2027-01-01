# Anita V4 static review and compatibility update

Reference: [Sammie2007/Anita-V4](https://github.com/Sammie2007/Anita-V4/tree/135e46ebbd8afa4818f902fbbb05fe7943be566a), commit `135e46ebbd8afa4818f902fbbb05fe7943be566a`, reviewed on 2026-12-26. The repository contains an MIT license by David Cyril. Sammie-MD implements original equivalents rather than importing the obfuscated code or third-party assets.

## What the deobfuscation established

Read the recursive Git tree and the JavaScript as text, without executing it. The entry point uses long Unicode identifiers, numeric constant indirection, escaped literals, an LZW-compressed string table and multiple scrambled 91-symbol alphabets. Reimplemented the string decoding independently and extracted 212 entries from the primary encoded table. The decoded strings identify:

- `QUEEN_ANITA-V4.js` and `main.js` from the host `anita.david-cyril.net.ng`.
- A similarly hosted `thumb.png`.
- Filesystem/path/HTTPS imports, destination paths, and a dynamic `require` of a resolved filename.

Neither of the two main JavaScript payloads is committed in the fork. A read-only retrieval attempt for both remote URLs returned inaccessible. Decoding the local loader does not recover those missing files. No downloaded/external JavaScript was executed; a full command inventory of the remote payload is not available. No legacy `.env` values, data directories, credentials or artwork were copied.

## Readable local command registrations

`lib/group.js` has 35 named command registrations. Compatibility uses the existing Sammie-MD owner and group access rules; aliases and behaviors may differ from the reference.

| Reference commands | Sammie-MD |
| --- | --- |
| join, left | New owner-only `.join` (one invite link from self-chat), `.leave yes` / `.left yes` (current group) |
| ginfo, setdesc, setname, invite, revoke, poll, promote, kick, demote, del | Existing current-group commands; added compatibility aliases `.ginfo`, `.setgdesc`, `.gdesc`, `.setgname`, `.gname`, `.revoke`, `.dlt` |
| group, mute, unmute, lock, unlock | Existing `.group on/off/status` and `.open`/`.close`; added `.mute`/`.unmute` aliases and `.lock`/`.unlock` |
| listrequest | New admin-only aggregate request count. Review actual individual join requests in WhatsApp. |
| acceptall, rejectall | Not imported; avoids blanket membership actions. |
| add | Sammie-MD's existing member command-access grant is retained, not participant invitation. |
| newgc, gpp, fullgpp | Not implemented. Group creation and group profile uploads are best handled directly in the WhatsApp app; the current SDK image processing options were not installed on Termux. |
| common, diff, num, getjids, kik | Not imported; they enumerate contact/group membership or bulk-remove people. |
| tagall, tag, tagadmin, broadcast | Not imported; no mass pings or broadcasts. |
| pick, ship | Not imported; use `.choose` with explicitly supplied options instead. |

## Other visible helpers and configuration

| Source evidence | Original local implementation |
| --- | --- |
| Audio edit helpers in `lib/functions.js` | Bass, lower/higher pitch, fast/slow, nightcore, reverse, robot, smooth, chipmunk, gentle crunch, normalization. Fixed FFmpeg filters operate on explicitly supplied ordinary media only; no extreme volume boost. |
| Conversion/EXIF/HDR helpers | Existing stickers/audio/voice/image conversion; new tovideo, HD sharpening/upscaling (not AI reconstruction), grayscale, brightness and blur. Animated WebP support depends on the installed FFmpeg decoder. |
| Math and level helpers | Arithmetic quizzes at 3 difficulty levels, rank/XP, opt-in nickname and group leaderboard; existing RPG economy. |
| Clan and pet helpers | Original group-local clan creation/join/leave, missions, ranking; virtual pet adoption, feeding, training. |
| AFK, premium/registration | Existing AFK and individual group grants, new opt-in game nicknames; no paid tier. |
| Runtime and media size helpers | Runtime alias, UTC date countdown and reported file size. |
| UNO/werewolf state and helpers | Not reproduced; the original private game protocols and complete command declarations are unverified. |
| External social/video/audio downloaders, image generators, upload services, lyrics, screenshot services | Not imported. Existing allowlisted authorized direct image/PDF downloads only; local media editing and optional explicitly configured AI remain available. |
| Status/typing/read/call/moderation config | Existing opt-in auto-view, auto-read, auto-typing, call rejection and group moderation, command acknowledgments. No automatic mass status reactions, anti-delete or view-once recovery, remote session pairing, contact export or bulk messaging. |

No new external dependency or paid API is required. All new code is in the clean branch. The existing WhatsApp account/session database and data directory are untouched by a normal Git update. Live WhatsApp group actions still require the account holder to test them with permission.
