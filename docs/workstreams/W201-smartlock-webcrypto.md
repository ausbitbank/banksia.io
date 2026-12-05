# W201 — SmartLock WebCrypto envelope

Date: 2026-12-05
Status: implemented and verified locally
Scope: the SmartLock key-at-rest envelope and its async call sites.

## Why

SmartLock encrypted imported posting/active/memo keys with SJCL AES-CCM and a
pure-JavaScript PBKDF2. At 310,000 iterations one key took about **1.1 s** on a
desktop; a first unlock of one role paid that cost, and importing three roles
paid it three times. On a mid-range phone the wait was several times longer.

WebCrypto runs PBKDF2 in native code. The same 310k work takes about **135 ms**
on this machine, so the envelope could use OWASP's 600,000-round recommendation
and still be roughly four times faster than the old 310k SJCL path.

## Shipped

- New SmartLock records use PBKDF2-SHA256 (600,000 iterations, 16-byte salt) +
  AES-256-GCM through WebCrypto, stored as the same base58 string shape in
  `ausbitdev_peaklock_v2`.
- The AES-GCM additional authenticated data is bound to the permission role
  (`banksia.smartlock.key.v1|posting`, `…|active`, `…|memo`), so a ciphertext
  cannot be moved between permission slots.
- Legacy SJCL AES-CCM records still decrypt with their embedded KDF parameters.
  After a successful decrypt, that role is re-encrypted with the WebCrypto
  envelope. Unlocking upgrades the posting key; active/memo are upgraded lazily
  the first time they are used.
- `encryptKey`, `decryptKey`, `getMemo`, `getActive`, `unlock` and `save` are
  now async. Posting-key access from memory (`getPosting`) and all session
  timeout helpers stay synchronous.
- A failed upgrade write is logged and ignored, so storage pressure or private
  mode cannot turn a successful unlock into an error.
- `docs/SECURITY.md` now describes the WebCrypto envelope and the legacy
  upgrade path.

## Files

- `src/components/smartlock/utils.js`
- `src/components/smartlock/store.js`
- `src/components/smartlock/api.js`
- `src/components/account/AccountLoginForm.vue`
- `src/components/userLogin.vue`
- `tests/unit/smartlock-kdf.spec.js`
- `tests/unit/smartlock-session.spec.js`
- `tests/unit/smartlock-cache.spec.js`
- `docs/SECURITY.md`

## Verification

- `bunx vitest run tests/unit/smartlock-kdf.spec.js
  tests/unit/smartlock-session.spec.js tests/unit/smartlock-cache.spec.js` —
  **16 passed**, including legacy decryption and posting-role upgrade.
- `bun run test:affected` — **220 passed**, 14 slow tests skipped.
- `bun run test` — **397 files / 3,696 tests passed**.
- `bun run lint` — clean apart from the pre-existing `src/services/market.js`
  unused `mid` warning.
- `bun run build` — succeeded.
- Local benchmark, Node 26 / desktop, one key: **~265 ms encrypt**, **~265 ms
  decrypt** at 600k iterations. The old SJCL 310k path measured **~1.1 s** per
  key.

## Remaining

- The first unlock of a legacy record still pays the SJCL decrypt once
  (`~1.1 s` at 310k) plus the WebCrypto upgrade. Later unlocks use WebCrypto.
- `sjcl` remains in the lazy SmartLock chunk solely for legacy decryption. It
  can be removed after the migration window, or made a dynamic import once
  legacy records are rare.
- WebCrypto is required for new SmartLock writes. The app already requires it
  for Vault and other modern paths.
