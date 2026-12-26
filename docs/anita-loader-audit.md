# Anita V5 controlled execution audit

Date: 2026-12-26. Scope: entry point inside the legacy archive and the upstream Anita V5 entry point; static checks of the archived project.

## Evidence

The legacy main entry point is heavily obfuscated. A controlled Node.js 24 execution in a filesystem jail and isolated network namespace used a minimal mock of the logging dependency. No real credentials or personal data were included.

1. With no cached components and networking disabled, the legacy loader reached initialization, requested a remote JavaScript component, and failed at synchronization (exit 1).
2. A local HTTPS response fixture supplied two harmless JavaScript components. The loader saved both locally and then loaded `main.js` using Node's module loader. The fixture printed its unique marker.
3. With both fixture files cached and networking again disabled, the loader reported that it was ready and executed the cached `main.js` (exit 0).
4. The current upstream entry point likewise attempted to fetch a JavaScript component, from a different host, before failing because networking was disabled.

The fixture was not the real remote payload. The test demonstrates that the legacy entry point accepts and runs JavaScript received via its configured download mechanism; it does not establish that the original developer's payload is malicious. The actual remote code was unavailable to inspect and may change without any GitHub commit. Therefore the complete bot, its permissions, and its command behavior have not been verified.

## Additional static findings

- 144 extracted files, including 65 JavaScript files; three failed Node syntax checks.
- The lockfile has 997 package entries; multiple WhatsApp libraries and floating dependency ranges complicate auditing.
- Some local imports could not be resolved in the archived file tree.
- The legacy archive contains credential-like material and prefilled private user/contact records. Do not publish or deploy it. No credential values or personal identifiers are included in this report.
- The GitHub repository has an Apache 2.0 license; upstream's package metadata declares MIT, but its current file tree has no standalone license. This starter does not reuse that code.

## Recommended next actions

- Revoke and rotate any exposed credentials, and assess removal of sensitive material from the default branch and history, including forks and cached copies.
- Do not use legacy pairing pages or grant the opaque loader access to a WhatsApp session.
- Obtain an inspectable copy of the complete bot source if a further review of the legacy implementation is desired.
- Use the original offline starter on this branch as a foundation; add a version-pinned, reviewed transport adapter and tests before live use.

This branch does not rewrite history or remove the legacy archive from the default branch. It does not establish that the upstream bot is malware.
