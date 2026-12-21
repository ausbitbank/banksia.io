# W221 — Passkey-protected SmartLock and Vault keys

Date: 2026-12-21
Status: implemented and verified locally

## Scope

Add WebAuthn passkey protection to existing SmartLock and Banksia Vault key
storage without adding a new signing authority or changing the on-chain
protocol.

- Added shared WebAuthn PRF and WebCrypto helpers in
  `src/services/passkeyPrf.js`: capability detection, PRF credential
  registration/authentication, HKDF-SHA256 key derivation, AES-256-GCM sealing,
  Base64URL helpers and typed errors.
- SmartLock accounts can enroll passkey slots that wrap the posting, active and
  memo role keys. Each slot is bound to `username`, `role` and `credentialId`
  by AAD; the existing password-encrypted blobs remain in place as a fallback,
  so losing a passkey does not lock the account out. Enrollment and removal
  still require the SmartLock password. Unlock is a fresh passkey ceremony and
  active/memo actions keep their explicit confirmation.
- Shared SmartLock unlock prompt in `src/services/smartlockUnlockPrompt.js`
  lets login-adjacent prompts, image uploads, the signing queue, Lightning
  keepsats and Vault bulletins offer a passkey unlock when one is available,
  with a password fallback. The SmartLock device review card shows passkey
  labels and public metadata only, never wrapped key material.
- Vault reader keys can be protected by passkey-wrapped JWK slots. The stored
  record keeps public metadata plus passkey slots; unlocking derives a
  non-extractable AES-256-GCM key from the passkey PRF output and caches it in
  memory for the page session only. Recovery export and removing a passkey
  require a fresh passkey tap. Removing the last passkey restores the legacy
  extractable-key record; rotation is refused while passkey protection is
  active.
- Members-only posts can unlock a passkey-protected device key directly from
  the locked paywall with a fresh passkey tap (`reader-locked` state). The
  reader subscriptions page manages device-key passkeys and exposes recovery
  guidance.
- Updated `docs/SECURITY.md` and `docs/integrations/vault-protocol.md` with the
  passkey key derivation, AAD binding, fallback and residual-risk model.

## Routes and components

- `src/services/passkeyPrf.js`, `src/services/smartlockPasskey.js`,
  `src/services/smartlockUnlockPrompt.js`,
  `src/services/vault/vaultReaderPasskey.js` — shared passkey primitives and
  slot wrapping.
- `src/components/smartlock/api.js`, `index.js`, `store.js` — passkey
  enrollment, unlock and removal on SmartLock records.
- `src/components/UserLogin.vue`,
  `src/components/settings/SmartLockDeviceCard.vue`,
  `src/components/Queue.vue`, `src/components/ImageUploadButton.vue`,
  `src/components/lightning/KeepsatsPanel.vue` — passkey unlock entry points
  and device-card management.
- `src/services/imageSigning.js`, `src/services/vault/vaultSigning.js` — accept
  passkey unlock results from injected prompts while preserving the password
  path.
- `src/services/vault/vaultReaderKey.js`,
  `src/services/vault/vaultStatusText.js`, `src/stores/vault.js`,
  `src/components/blog/VaultLockedSection.vue`,
  `src/components/blog/VaultPaywall.vue`,
  `src/components/blog/VaultTieredSections.vue`,
  `src/pages/blog/BlogPost.vue`, `src/pages/blogVault.vue`,
  `src/pages/compose.vue`, `src/pages/post.vue`,
  `src/pages/subscriptions.vue` — passkey-protected reader key unlock,
  paywall unlock, device-key management and reader-locked status.
- `src/services/smartlockAudit.js` — public passkey metadata in the device
  audit summary.
- `src/i18n/messages/*.js` — passkey and SmartLock prompt strings across the
  supported locales.
- `tests/unit/fakePasskey.js`, `tests/unit/smartlock-passkey.spec.js`,
  `tests/unit/vault-reader-rotation.spec.js`,
  `tests/unit/vault-render.spec.js` — fake-authenticator and passkey flow
  coverage.

## Authority and privacy

No new Hive authority, posting path, signing key or storage scope was added.
Passkey slots wrap existing SmartLock role keys or Vault reader private JWKs;
the browser stores only public metadata, wrapped ciphertext and credential
labels. AAD binds SmartLock slots to
`banksia.smartlock.passkey.v1|username|role|credentialId` and Vault reader
slots to `banksia.vault.reader.v1|blog|account|credentialId`, so wrapped keys
cannot be moved between accounts, blogs, roles or credentials. Passkey
unlocking does not write raw private keys to `localStorage`, `sessionStorage`,
the service worker, logs or analytics. Password and legacy reader-key paths
remain available on browsers or authenticators without PRF support.

## Verification

- `bun run lint && bun run typecheck` — clean.
- Targeted unit runs: SmartLock passkey, Vault reader rotation/render,
  signing prompt and i18n/icon coverage — passed, including the new
  password-only, passkey and password-fallback prompt cases.
- `bun run test:all` — full unit suite (448 files / 4,380 tests), production
  build and full Chromium E2E (409 passed in 7.2m) passed.
- Browser build included the new Vault paywall, subscriptions and SmartLock
  device-card assets.

## Remaining work

- No physical hardware-authenticator or live platform-passkey smoke was run in
  this environment; WebAuthn PRF coverage is unit-tested with a fake
  authenticator. Run a real-device smoke on desktop and mobile before
  advertising passkey protection as broadly available.
- Passkey availability remains dependent on browser/authenticator PRF support;
  unsupported environments continue to use SmartLock passwords or the legacy
  Vault reader-key record.
