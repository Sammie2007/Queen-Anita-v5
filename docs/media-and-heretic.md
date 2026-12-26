# Sammie-Media and strict AI mode

## What's new

The media service is deployed separately at [Jinwah/Sammie-Media](https://huggingface.co/spaces/Jinwah/Sammie-Media) on free ZeroGPU. It never uses your existing AI token or WhatsApp session. Source is in `deploy/hf-media`; the Space uses revision-pinned DreamShaper 8, a CPU U2NetP background-removal model and pinned CPU Whisper Tiny. ZeroGPU is a shared daily quota, not unlimited GPU hosting. [ZeroGPU documentation](https://huggingface.co/docs/hub/spaces-zerogpu).

The current repository includes 258 canonical commands, with 69 gated by optional configuration. This is not a claim of 258 immediately available independent external services.

## Connect privately from Termux

1. In Hugging Face, make a fine-grained read token granting **access to the content of your private Sammie-Media Space only** at [token settings](https://huggingface.co/settings/tokens).
2. Stop the existing bot with Ctrl+C. Run these commands:
   ```sh
   cd ~/Sammie-MD
   git pull --ff-only
   npm test
   read -rsp "Paste Media Space read token: " media_token; echo
   if [ -n "$media_token" ]; then
     sed -i '/^MEDIA_HF_TOKEN=/d' .env
     printf '\nMEDIA_HF_TOKEN=%s\n' "$media_token" >> .env
     chmod 600 .env
   fi
   unset media_token
   npm start
   ```
3. In WhatsApp self-chat, test `.mediahealth`, then `.imagine a mountain sunrise`. The current `.ai` and `.gemma` commands still use the original Sammie-AI Space.

Never share tokens in chats or public GitHub files. Keep your .env, data/auth.db, data/auth.ready and data/state.json. Your existing pairing is unaffected by normal updates.

## Media commands

| Command | Actual implementation |
|---|---|
| imagine / text2img / diffusion / dreamshaper | DreamShaper 8 text-to-image in private Space |
| toanime yes \| optional description | DreamShaper image-to-image transformation |
| removebg yes | U2NetP CPU segmentation, transparent PNG |
| upscale yes | CPU Lanczos upscale & sharpening, not proprietary Remini |
| transcribe yes | CPU Whisper Tiny, first 30 seconds of authorized speech |
| image2video / i2v | Local FFmpeg 3-second camera zoom from still image |
| txt2vid | DreamShaper generated still + local camera motion, not genuine temporal model generation |
| jail | Local stylized bars overlay |
| mediahealth | Confirm private Space connectivity |

For edit/transcribe commands, attach or quote ordinary media with permission. Confirmation is explicit, and the bot does not transfer disappearing/view-once content. Inputs are resized or converted locally with FFmpeg before the request, and bounded to 4 MiB. No arbitrary external URL returned by a model is fetched.

## Status and other features

- `.autostatusreact on/off`: opt-in hearts on new ordinary statuses addressed to the original author only. At most ten reactions per hour and one per author per six hours; no status media archive.
- `.gcstatus yes | text`: a confirmed group status, admin-only with the linked account verified as admin and group controls enabled.
- `.postnews yes | text`: one ordinary group announcement, admin-only.
- `.setgc on/off/status`, `.gcsetting`: existing group settings aliases.
- `.setchannel CHANNEL_JID`, then `.postch yes | text`: owner self-chat only, verify current channel admin role for each operation.
- `.statusaudience` accepts up to five verified explicit international numbers (or `clear`); `.poststatus yes | text` posts only to that audience. Selected JIDs are stored in the local private state, not contacts or status content.
- `.label add ID` / `.label remove ID`: request an existing Business label change for current chat; availability depends on the linked WhatsApp account.
- `.debug`, `.antibug`, `.set`, `.clearcache yes`, `.storefilter word`: non-secret diagnostics, settings guide, private note search and current user's in-memory game cache only.
- `.shorturl yes | HTTPS public link`: owner direct chat only, exact allowlisted public domains and no query/auth details. Uses [is.gd's API](https://is.gd/apishorteningreference.php).

These WhatsApp commands use pinned SDK-supported operations and have mocked authorization/dispatch tests; WhatsApp can refuse an operation or change the protocol. They have not been live-tested against your paired account.

## Heretic

See [deploy/heretic](../deploy/heretic/README.md). The pinned upstream tool and original anti-sycophancy experiment provide a reproducible future weight-modification workflow using original benign calibration and held-out prompts. `.strict` uses the existing AI with a direct accuracy-first style prompt; this is not weight training. The current model is not overwritten. The Heretic optimization was not run because suitable free long-duration hardware is not available. Do not start paid Jobs or try to evade GPU limits.

## Remaining limits

There is no unlimited new API token service. Wan and other real video-generation models, additional proprietary model APIs, arbitrary screenshots, client-specific theme/bubble/wallpaper modification, and other platform-dependent operations are not connected. No adult-site downloaders, unauthorized platform media extraction, deleted or view-once bypass, covert surveillance, or remote account credential capture. Image model names requiring independent real providers remain disabled until configured. No paid resource was provisioned.
