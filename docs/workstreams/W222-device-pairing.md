# W222 — Local QR device pairing for SmartLock and Vault reader keys

Date: 2026-12-21
Status: implemented; verified (physical two-device smoke pending)

## Scope

Add an offline device-to-device transfer flow so a Vault reader key or a
SmartLock account can be moved to a second device without recovery files or
copying plaintext keys through the clipboard.

- Added `src/services/devicePairing.js`: short-lived P-256 ECDH pairing between
  two browsers with a compact `bpr1` request / `bps1` reply protocol. The
  request carries only the ephemeral public key, session id, purpose and
  normalized context. The reply seals the transfer payload with
  HKDF-SHA256/AES-256-GCM bound to the scope, session id, ephemeral public keys
  and target/source context; the session key is discarded after one accepted
  reply. A six-digit confirmation code is derived from the transcript for visual
  comparison.
- Added `src/components/DevicePairingQr.vue` (local QR rendering via `uqr`) and
  `src/components/DevicePairingDialog.vue` (QR display, camera scanning with
  `jsqr`, manual paste fallbacks and source approval step). Camera frames are
  decoded locally, the stream stops when a code is read or the dialog closes,
  and no frame is uploaded or retained.
- Vault: `exportReaderKeyForTransfer` and `importReaderKeyTransfer` in
  `src/services/vault/vaultReaderKey.js`; passkey-protected records require a
  fresh passkey tap to export, the receiving device creates a new passkey slot
  and stores only the wrapped record. Added `validateReaderKeyPair` in
  `src/services/vault/vaultCrypto.js` so transfer/recovery payloads must have a
  private scalar matching their public point. Legacy unprotected keys warn
  before transfer. `src/pages/subscriptions.vue` exposes Receive and Transfer to
  device actions on the reader-key card.
- SmartLock: `exportAccountForTransfer` and `importAccountForTransfer` in
  `src/components/smartlock/index.js` with atomic `saveWithPasskey` in
  `src/components/smartlock/store.js`. Transfer decrypts with the SmartLock
  password; receiving creates a new passkey slot, stores the password blobs as
  fallback and caches only the posting key. `src/components/settings/SmartLockDeviceCard.vue`
  exposes Receive and Transfer actions.
- Updated CSP `Permissions-Policy` in nginx snippets and `docs/SECURITY.md` to
  allow same-origin camera access for the local QR scanner and document the
  pairing key exchange, storage and trust model.
- Added `device-pairing`, pairing-dialog, SmartLock transfer and Vault reader
  transfer tests; added 50 `pairing.*` strings across all supported locales.

## Routes and components

- `src/services/devicePairing.js` — pairing protocol and session lifecycle.
- `src/components/DevicePairingQr.vue`, `src/components/DevicePairingDialog.vue`
  — QR display/scanning and approval flow.
- `src/services/vault/vaultCrypto.js`, `src/services/vault/vaultReaderKey.js`,
  `src/pages/subscriptions.vue` — Vault reader-key transfer and keypair
  consistency validation.
- `src/components/smartlock/store.js`, `src/components/smartlock/index.js`,
  `src/components/settings/SmartLockDeviceCard.vue` — SmartLock account
  transfer and passkey-slot enrollment on the receiving device.
- `deploy/nginx/**`, `tests/unit/csp.spec.js`, `docs/SECURITY.md` — camera
  permission and security documentation.
- `src/i18n/messages/*.js`, `tests/unit/device-pairing.spec.js`,
  `tests/unit/device-pairing-dialog.spec.js`,
  `tests/unit/smartlock-passkey.spec.js`,
  `tests/unit/vault-reader-rotation.spec.js` — UI strings and transfer tests.
- `package.json`, `bun.lock` — `jsqr` dependency for local QR decoding.

## Authority and privacy

This feature adds no Hive authority, signing key or network service. Pairing
runs entirely between two browsers; the QR request/reply never reaches a server
and ephemeral ECDH private keys stay in memory. Reply ciphertext is bound to the
scope, session id, ephemeral keys and context, and replies are accepted once.
The receiving device stores only a passkey-wrapped Vault reader record or a
SmartLock password blob plus passkey slot; raw private key material is not
written to `localStorage`, `sessionStorage`, logs or analytics. Camera access is
limited to same-origin and only requested when the user opens the scanner.

## Verification

- `bun run lint` and `bun run typecheck`: passed.
- Targeted pairing tests passed: `device-pairing.spec.js`,
  `vault-reader-rotation.spec.js`, `smartlock-passkey.spec.js` (24 tests) and
  `device-pairing-dialog.spec.js` (1 test).
- Full unit suite: 450 files / 4,393 tests passed. The command exits 1 on a
  pre-existing unhandled rejection in `tests/unit/comment-form.spec.js`
  (`Vite module runner has been closed`), which reproduces in isolation on
  unchanged code.
- Production build succeeded (`20261221T052650Z-250c8fdfa13c`).
- Full Chromium E2E: 409 passed (9.2m).
- No physical two-device camera/QR smoke was run in this environment; the
  camera and hardware passkey paths are covered by protocol/unit tests and the
  fake WebAuthn double. Run a real-device smoke before broad release.

## Remaining work

- Physical desktop/mobile passkey and camera smoke.
- Optional: localized copy for the Vault subscriptions pairing dialogs (the
  existing subscriptions page is English-only).
