# Always-on hosting and private pairing

The bot is a long-running outbound WhatsApp Web connection, not a serverless website. Use a Docker-capable service or VPS with persistent storage at `/app/data` and outbound network access. Only one service replica may use the session at a time. Do not publish a web domain for this worker.

## Deploy with Railway

1. Connect your Railway account to GitHub and create a service from `Sammie2007/Queen-Anita-v5`, branch `security/clean-starter` (not the legacy main branch).
2. Build using the repository Dockerfile, use its default start command (`npm run cloud`), and mount a persistent service volume at `/app/data`.
3. Use one replica. Set `DATA_DIR=/app/data`, `BOT_MODE=private`, and `RAILWAY_RUN_UID=0` if Railway's root-owned volume requires it. The image entrypoint gives the expected data mount to the non-root node user and drops privileges. Leave AI and account automations off unless needed. Do not configure a public domain, public TCP proxy, or HTTP health check.
4. Ensure the deployment is running. The initial log reports it is waiting for private pairing; there is deliberately no public listener or pairing code in service logs. Hosting and storage may incur charges; check your plan/usage limits.
5. Open an authenticated shell inside the running service (provider dashboard or Railway CLI with your own registered SSH key). Railway's SSH instructions: https://docs.railway.com/cli/ssh
6. In the authenticated terminal, run:

```sh
cd /app
# If you are logged in as root, drop privileges to match the worker:
gosu node:node npm run pair:once
# If you are already logged in as the node user, instead use:
# npm run pair:once
```

Enter your own WhatsApp number in the private terminal and wait for the linking code. In the WhatsApp app, open Linked Devices, choose the option to link with a phone number, enter the code, and approve the connection. The pairing command saves its own SQLite state, releases the bot lock, writes a non-secret readiness marker, and exits. The running supervisor notices the marker and starts the bot. Do not post the linking code or session data into chat, logs, screenshots, repositories, or public pairing portals. The pairing CLI output belongs only in your private authenticated terminal.

Try `.ping` and `.menu` from the linked account. Verify that the worker reports connected, but do not expose session files or message content.

The supervisor never pairs automatically. It waits when the ready marker is absent, respects the exclusive bot lock, and backs off between unexpected worker exits. A permanent login failure or conflicting session clears readiness rather than repeatedly attempting to reconnect. If the account is logged out, remove the linked device in WhatsApp, stop/review the service, and reset its own auth store before pairing again; never reuse an inherited session.

## Direct VPS

Use the Docker instructions in the repository README or run `npm ci --ignore-scripts` followed by `npm run pair:once` and then `npm run cloud` under your own account/service manager, with a secure persistent data directory. Keep the service private.

## References

- Railway services and volumes: https://docs.railway.com/services and https://docs.railway.com/volumes
- Railway SSH: https://docs.railway.com/cli/ssh
- Railway pricing: https://docs.railway.com/pricing/plans
- Baileys pairing: https://baileys.wiki/authentication/pairing-code

No live cloud deployment, actual WhatsApp account linking, or Docker image build is established by these instructions alone.
