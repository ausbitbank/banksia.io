# W198 — Vault relay tier bundle and tier-aware reads

Date: 2026-12-05
Status: implemented and verified locally; deployed in production build
`cd96d303` (2026-12-07).
Depends on: W89 (Vault), W197 (per-tier isolation).

## Scope

Close the W197 follow-up: the creator vault became per-tier, but the relay
bundle still carried one member keyring. A relay serving a named product tier
therefore wrapped the member ring key under a higher-tier grant, which opened the
wrong keyring (or failed closed). This workstream extends the relay bundle
schema, makes the relay seal `tierKeyrings` and issue with the product tier's key
set, and keeps both repositories and their documentation aligned.

This is a wire-contract, reader-selection and relay change only. It adds no
tier-management UI, pricing, trials, gifts, media encryption or archive
re-encryption. It also fixes the reader lookup for a device that holds more than
one tier in the same bulletin.

## Data model

Relay bundle plaintext (`banksia.vault.relay@1`):

```json
{
  "keyring": { "2026-11": "<32-byte base64url>" },
  "ringKid": "2026-11",
  "ringKey": "<32-byte base64url>",
  "period": "2026-11",
  "createdAt": "2026-11-28T12:00:00Z",
  "ringId": "opaque-reuse-id",
  "tierKeys": {
    "patron": {
      "kid": "2026-11",
      "keyring": { "2026-11": "<32-byte base64url>" },
      "ringKid": "2026-11",
      "ringKey": "<32-byte base64url>",
      "ringId": "opaque-tier-reuse-id"
    }
  }
}
```

- `member` stays in the top-level fields; `tierKeys` holds only named tiers.
- Every key set is validated before sealing or import: `YYYY-MM` periods,
  32-byte content and ring keys, optional non-empty `ringId`.
- A bundle without `tierKeys` remains a valid single-tier (member) bundle.

Delegated bulletin:

- `keyring` is the sealed member keyring. `tierKeyrings[tier]` carries each named
  tier from the bundle.
- A named tier is sealed with AAD
  `banksia.vault.keyring.v1|<blog>|<period>|<tier>`, matching §9.3 and the app.
  The member keyring keeps the older two-field AAD.
- The relay wraps grants with the product's declared tier ring key and tags the
  v1 entry / v2 sixth tuple element. A missing product tier is a hard error; the
  relay never falls back to the member ring key.

## Components

Banksia app (`ausbitdev/banksia.io`):

- `src/services/vaultRelay.js` — `createRelayBundle` accepts and validates
  `tierKeys`; `openRelayBundle` returns normalized tier sets.
- `src/services/vaultRelaySync.js` and `src/pages/blogVault.vue` — pass
  `vault.tierKeys` into both the managed upload and the manual export.
- `src/services/vaultUnlock.js` and `src/stores/vault.js` — `findGrantEntry`
  selects by `rkt` **and** the post's tier. A device holding both a member and a
  higher-tier grant no longer takes the first entry and fails `wrong-tier`.
- `src/services/vaultPending.js`, `src/services/vaultBulletin.js`,
  `src/pages/subscribe.vue` and `src/pages/blogVault.vue` — status/pending and
  carry-forward checks match the plan tier instead of any entry for the `rkt`.
- Tests: `vault-relay` (round-trip, invalid tier/member/short key, relay bulletin
  with `tierKeyrings` and tamper rejection), `vault-relay-sync` (uploaded bundle
  carries the tier set), `vault-render` (entry lookup by reader key + tier),
  `vault-bulletin` (pending check by tier) and `vault-subscribe` (plan-tier
  polling).
- `deploy/relay-portal/lib.mjs` — validates the optional `tierKeys` plaintext
  before the worker accepts an upload, so a malformed tier set cannot take down
  a managed relay on restart.

Relay (`ausbitbank/banksia-vault-relay`):

- `src/bundle.ts` — `RelayBundlePlaintext.tierKeys` validation, normalization and
  zeroing.
- `src/crypto.ts` — optional tier AAD for `sealKeyring`/`openKeyring`.
- `src/bulletin.ts` — seals and signs `tierKeyrings` in v1 manifests/parts and v2
  sharded manifests; verification rejects a member entry or malformed blob.
- `src/relay.ts` — selects the product tier key set, wraps with its ring key,
  keys reuse by `tier:rkt`, and fails closed when the tier is absent.
- `src/doctor.ts` — reports the bundle's named tiers, the product tier and a
  `bundle-tier` check.
- Tests: bundle round-trip, tier AAD tag failure, v1/v2 tier sealing, named-tier
  issuance end-to-end and missing-tier fail-closed.

## Compatibility

- Additive to `banksia.vault.relay@1` and `banksia.vault@1`. The protocol version
  does not change; an unknown optional field is ignored by older readers.
- An older relay ignores `tierKeys` and stays member-only. Named-tier delegated
  issuance requires the updated relay.
- A relay still serves one configured product. Multiple products/tiers from one
  relay remains a follow-up; the bundle and bulletin are ready for it.
- Existing single-tier bundles, creator bulletins and self-signed issuance are
  unchanged.

## Security and authority

- The bundle carries every exported tier. A compromised relay can read those
  tiers, so export only tiers the relay should serve. This is documented in both
  security models.
- Moving a sealed tier keyring into another tier or the member slot fails the
  AES-GCM tag check.
- The relay still never receives the creator's posting/active key and never
  moves funds. Certificate, revocation and reader-device rules are unchanged.
- Revocation remains forward-only; no server-side decryption is introduced.

## Verification

- `bun run test` — 395 files, 3,670 tests passed.
- `bun run lint` — clean except the pre-existing `src/services/market.js`
  unused-variable warning.
- Relay `npm test` — 12 files, 115 tests passed.
- Relay `npm run build` and `npm run typecheck` — passed.
- Cross-repo smoke: a tier bundle created by the app opens in the built relay
  validator, and a relay-authored bulletin with `tierKeyrings` verifies through
  the app reader (`verifyBulletin({ allowDelegation: true })`).

## Limits and follow-ups

- No tier-management UI or multiple membership products. The dashboard still
  issues one plan tier; `tierKeys` can be populated by the vault code and tests.
- One relay still watches one product. The bundle and bulletin carry every
  exported tier, but the relay publishes entries only for its product tier. Do
  not point a single relay at a subset of a multi-product blog yet: its newer
  bulletin would supersede the creator's and omit the other tiers' entries.
  Multi-product relay issuance needs a payment-to-tier mapping and a merged
  bulletin strategy.
- Encrypted media, trials, gifts/claim codes, annual/lifetime plans and archive
  re-encryption remain separate W89 follow-ups.
