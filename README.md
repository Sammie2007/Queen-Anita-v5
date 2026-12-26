# Sammie-MD (working name)

An original, dependency-free offline command-engine starter for a future WhatsApp bot. This branch deliberately excludes the legacy Anita V5 archive and its opaque remote loader.

**Current status:** local command routing only. No WhatsApp transport, pairing, live messaging, external APIs, or user database is implemented. Do not deploy this branch as a live WhatsApp bot.

## Try it locally

Use Node.js 20 or newer. No dependencies need to be installed.

```sh
npm test
npm start -- .help
npm start -- .ping
npm start -- .echo Hello
```

Set the environment variables in `.env.example` in your shell if you want to change the name or prefix. The starter does not read .env files automatically. Owner commands are tested using synthetic identifiers, not account credentials.

## Security

- No remote JavaScript is downloaded or executed.
- No real session credentials or contact data are included.
- Owner-only commands deny access unless the owner is explicitly configured.
- The next step is a reviewed, independently implemented WhatsApp adapter with secure account setup and no committed credentials.

See [the execution audit](docs/anita-loader-audit.md). Removing an archive at the branch tip does not erase existing Git history. The owner must address any previously exposed credentials and private data separately.

The working name is provisional. Original Anita V5 code is not reproduced here.
