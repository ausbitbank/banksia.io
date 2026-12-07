# W197 — Vault tier isolation

Date: 2026-12-05
Status: implemented and verified locally; deployed in production build
`cd96d303` (2026-12-07).
Depends on: W89 (Vault), W196 (session workstream order only).

## Scope

Make a named Vault tier a real cryptographic boundary. Before this change the
`tier` field was only a label: one ring key opened the keyring for every reader,
so a `member` grant could decrypt `patron` content.

This workstream is **crypto isolation only**. It adds no pricing, tier-management
UI, trials, gifts, annual plans or encrypted media.

## Data model

- The creator vault keeps `member` in its existing top-level fields:
  `kid`, `keyring`, `ringKey`, `ringKid`, `ringId`.
- An optional `tierKeys` map holds one key set per named tier:
  `{ kid, keyring, ringKey, ringKid, ringId }`. `member` is not allowed in the
  map to avoid two sources of truth.
- A bulletin keeps the member keyring in `keyring` and adds an optional
  `tierKeyrings: { <tier>: sealedKeyring }` map. Each tier keyring is sealed
  with AAD `banksia.vault.keyring.v1|blog|period|tier`; the member keyring keeps
  the older two-field AAD.
- Entries already carried a `tier`; `buildBulletinEntries` now accepts a
  per-reader tier and a ring-key map, and keys reuse by `tier + rkt`.
- The reader requires `entry.tier === metadata.tier`. A mismatch fails with
  `wrong-tier` before any key is unwrapped. If `tierKeyrings` exists, the
  matching sealed keyring is required; a missing one also fails closed.
- Legacy budget: a bulletin **without** `tierKeyrings` may still open a
  non-member grant with the top-level keyring. This keeps pre-tier single-tier
  vaults readable. Once a bulletin has `tierKeyrings`, there is no fallback.

## Key and authority rules

- No server-side key custody or decryption. The existing posting-key bulletin
  signing and reader-device wrapping are unchanged.
- The posting key still signs bulletins only; no active key is requested.
- Tier isolation does not change payment, subscription, refund or revocation
  semantics. Revocation remains forward-only.
- A creator vault without `tierKeys` remains a single-tier vault. The dashboard
  still issues one plan tier; a future tier UI must populate `tierKeys` and
  assign readers to tiers before advertising multiple tiers.

## Components

- `src/services/vaultKeys.js` — optional `tierKeys` shape validation, creation
  and period rotation for every tier.
- `src/services/vaultCrypto.js` — tier-bound keyring AAD.
- `src/services/vaultBulletin.js` — per-reader tier entries, ring-key maps,
  `tierKeyrings` sealing in v1, part and sharded bulletins.
- `src/services/vaultGrant.js` — parse/validate `tierKeyrings`.
- `src/services/vaultUnlock.js` — tier match, keyring selection and legacy
  fallback.
- `src/pages/blogVault.vue` — passes the plan tier's key set and the vault's
  tier keyrings through the existing issue path. No new UI.
- Tests: `vault-keys`, `vault-crypto`, `vault-bulletin`, `vault-grant`,
  `vault-integration`.

## Verification

- `bun run lint` — clean apart from the pre-existing `src/services/market.js`
  unused-variable warning.
- `bun run test` — 394 files, **3,636 tests passed**, including new coverage for:
  - cross-tier keyring tag failure;
  - per-tier entries opening with the correct ring key and failing with the
    wrong tier header;
  - `tierKeyrings` in compact, parsed and sharded bulletins;
  - signed payload includes `tierKeyrings`;
  - reader success for a patron grant and `wrong-tier` for a member relabel.
- `bun run build` — succeeded.
- `bun run perf:check` — passed; compose and other route budgets unchanged.

## Limits and follow-ups

- No tier-management UI or multiple membership products yet. `tierKeys` can be
  populated by the creator vault code and tests, but the dashboard still issues
  a single plan tier.
- The relay bundle remains single-keyring (`keyring` + `ringKey`) in this
  workstream. **Superseded by W198:** the bundle now accepts an optional
  `tierKeys` map, the relay seals `tierKeyrings` and issues the product tier
  with that tier's ring key. A missing tier fails closed.
- Encrypted media, trials, gifts/claim codes, annual/lifetime plans and archive
  re-encryption remain separate W89 follow-ups.
- Full axe coverage for every theme/variant remains deferred.
