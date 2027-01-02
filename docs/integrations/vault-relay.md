# Banksia Vault relay companion (`banksia.vault.relay@1`)

Status: **companion integration for the optional W90 relay.** The base
`banksia.vault@1` protocol and self-sovereign issuer path are unchanged.

**Base protocol:** [`vault-protocol.md`](vault-protocol.md)
**Relay repository:** <https://github.com/ausbitbank/banksia-vault-relay>
**Operator guide:** <https://github.com/ausbitbank/banksia-vault-relay/blob/main/docs/OPERATIONS.md>
**Protocol:** <https://github.com/ausbitbank/banksia-vault-relay/blob/main/docs/PROTOCOL-RELAY.md>
**Hosted-service design:** [`vault-relay-hosting.md`](vault-relay-hosting.md)

Quickstart on a relay host:

```bash
git clone https://github.com/ausbitbank/banksia-vault-relay.git
cd banksia-vault-relay
npm ci && npm run build
node dist/cli.js init --blog alice --product alice/membership \
  --relay-account alice-relay --portal-url https://relay.example.com \
  --bundle ./banksia-relay-alice-2026-11.json --allow-stale-bundle
node dist/cli.js doctor
node dist/cli.js run --dry-run
node dist/cli.js run
```

When the blog has membership levels, repeat `--product` for every enabled level:

```bash
node dist/cli.js init --blog alice \
  --product alice/membership \
  --product alice/membership-patron \
  --relay-account alice-relay --portal-url https://relay.example.com \
  --bundle ./banksia-relay-alice-2026-11.json --allow-stale-bundle
```

All level products must declare the same container. Each product declares its
own `tier` and may inherit lower tiers. The relay verifies each payment against
the product named in its memo, then issues an entry for the purchased tier and
every inherited tier in one shared bulletin.

The portal URL is required by the relay's `run` command; replace the example
with the operator's public origin. A custom hidden vault container must be
passed as `--container <permlink>` to `init`/`add`; the managed portal reads it
from `blog.vault.container` and preserves it in the relay config.

The relay is a dedicated Hive account that watches verified HBD payments for one
creator blog and publishes delegated grant bulletins while the creator is
offline. It never receives the creator's posting/active key and never moves
funds. A missing, expired or revoked relay leaves the normal paywall and manual
creator issuance working.

## Certificate

`posting_json_metadata["banksia.io"].blog.vault.relay`:

```json
{
  "v": 1,
  "id": "banksia.vault.delegate",
  "blog": "alice",
  "delegate_account": "alice-relay",
  "delegate": "STM...",
  "scope": ["grant", "bulletin"],
  "notBefore": "2026-11-28T00:00:00Z",
  "notAfter": "2027-02-28T00:00:00Z",
  "nonce": "128-bit-random-base64url",
  "sig": "<creator posting signature>"
}
```

`sig` covers
`banksia.vault.delegation.v1|canonicalJson(certificate without sig)`. Writing
`blog.vault` without `relay` revokes it.

## Delegated bulletin

The bulletin remains `banksia_vault_bulletin`, is authored by the relay account
under the creator's container, and adds:

```json
{
  "signer": "alice-relay",
  "delegation": {
    "certHash": "sha256:<hex of canonical certificate without sig>",
    "delegate_account": "alice-relay",
    "delegate": "STM..."
  },
  "sig": "<relay posting signature>"
}
```

A relay that issues for a named tier also writes `tierKeyrings`, identical to a
creator-authored bulletin, and tags its entries with the product tier. Readers
use the unchanged tier rule: `entry.tier === metadata.tier`, and the matching
sealed keyring must open with the unwrapped ring key.

Readers must fetch the current certificate, verify the creator posting
signature, blog, scope, relay account/key and time window, require `certHash` to
match, then verify the bulletin with exactly `delegate`. The relay cannot update
`blog.vault.bulletin`; readers fall back to container replies and choose the
newest **valid** delegated bulletin when the creator pointer is stale.

## Reader changes

`src/services/vault/vaultUnlock.js` keeps the strict self-sovereign defaults. The
app opts in:

- `resolveBulletin({ allowRelay: true })` accepts a relay-authored reply only
  when `signer === comment author` and a `delegation` object is present, then
  verifies candidates newest-first.
- `verifyBulletin({ allowDelegation: true })` validates the creator certificate
  and the relay signature. Absent/expired/revoked/wrong-scope/wrong-key
  certificates fail closed and leave the paywall.
- All expiry, unwrap, keyring and payload checks are unchanged.

## Dashboard changes

`src/pages/blogVault.vue` adds a Relay card:

- create/re-issue a 365-day certificate by default (revocable at any time) from the relay account's on-chain posting
  key (the creator never types a private key);
- show certificate state, expiry, relay account/key and latest delegated
  bulletin;
- export the encrypted relay bundle with
  `{ keyring, ringKid, ringKey, period, createdAt, ringId?, tierKeys?,
  periodRings? }` (plus optional per-tier `periodRings`). The app uses
  `banksia.vault.relay@2`, a P-256 ECDH + HKDF-SHA256 + AES-256-GCM envelope
  encrypted to the relay's published `bundle_key`, whenever the relay status
  provides one. AAD is
  `banksia.vault.relay.v2|<blog>|<relay_account>|<epk.x>|<epk.y>`, HKDF salt is
  `banksia.vault.relay.v2|<blog>|<relay_account>`, info is
  `banksia.vault.relay.v2|key`, and the payload may be gzip-compressed. Relays
  without a `bundle_key` fall back to the v1 passphrase envelope
  (`banksia.vault.relay@1`, PBKDF2-SHA256 310k + AES-GCM, AAD
  `banksia.vault.relay@1|<blog>|<relay_account>`). Both envelopes and sealed
  keyrings may carry `comp: "gzip"` when gzip makes them smaller; the relay
  applies the same bounded decompression rule as the website. `tierKeys` is
  the creator vault's raw named-tier map per tier; `member` stays in the
  top-level fields;
- revoke by rewriting `blog.vault` without `relay`.

The app never includes the passphrase in the bundle or stores it. A v2 bundle
never sends a passphrase to the portal at all; the relay decrypts it with its
`RELAY_BUNDLE_PRIVATE_KEY`. A managed portal only keeps the passphrase for
legacy v1 tenants, described in the hosting notes.

`tierKeys` is additive and only present when the creator vault has named tiers.
A relay that supports it seals the member keyring as the bulletin `keyring` and
each named tier as `tierKeyrings[tier]` with AAD
`banksia.vault.keyring.v1|<blog>|<period>|<tier>`, then wraps the configured
product tier's readers with that tier's ring key. If the product tier is absent
from the bundle, the relay fails closed instead of wrapping the member key.
Because a bundle carries every exported tier, treat a relay as trusted for those
tiers' content; export only the tiers the relay is meant to serve. An older
relay ignores `tierKeys`, so named-tier delegated issuance requires a relay that
understands the field. A relay still publishes entries for only its configured
product tier. Do not enable one relay on a multi-product blog until that relay
can watch every product: its newer bulletin would omit the other tiers'
entries.

## Creator automation

Relay upkeep is attached to actions the creator already takes; there is no
monthly reminder to follow.

- **Pre-issued periods.** Unlocking to publish, opening the dashboard, or
  uploading a bundle ensures the current period has a content key and ring key
  and pre-issues the next period's key and ring in `periodRings`. The vault
  records each period's ring so the active month keeps using its own ring while
  the next month is already ready. Top-level `kid`/`ringKid` advance to the
  current UTC month on rollover; keyrings sealed into bulletins and bundles are
  filtered to `kid <= active period`, so future keys are never exposed.
- **Bundle sync.** `src/services/vault/vaultRelaySync.js` claims a one-time
  portal token, encrypts the bundle to the relay's public key when available
  (or uses the v1 passphrase envelope for older relays), and uploads it. It runs
  after a period rotation, after the dashboard's manual **Rotate period**,
  during the dashboard's unlock catch-up, and whenever the next period has been
  pre-issued. A failed upload records `pendingUpload` in
  `localStorage["banksia_vault_relay:<account>"]` and is retried on the next
  dashboard visit. That record contains no key material.
- **No re-export on rollover.** A bundle with a pre-issued next period keeps
  working across the month boundary. The relay selects the current month's
  content key and ring from `periodRings` (falling back to the bundle `period`
  for legacy bundles), so creators who last published in December stay live in
  January without re-exporting.
- **Passkey unlock and account backup.** The creator can wrap the vault
  passphrase under a WebAuthn PRF passkey in the dashboard or composer, and can
  store an encrypted vault backup in Hive account metadata
  (`banksia.io.vault.backup`) so another device can restore it with the
  passphrase. The local passphrase vault remains the fallback.
- **Certificate renewal.** On unlock, a still-valid certificate inside 30 days
  of expiry is re-signed and its `account_update2` is queued. One attempt per
  six hours avoids repeated posting-key prompts. Readers keep the normal paywall
  when a certificate is absent, expired or revoked.
- **One-click onboarding.** A provider listing deep-links with the relay
  account, portal URL, provider reference and recurrence. Unlocking the vault
  then creates the certificate, claims a token and uploads the bundle.
- **One status.** The dashboard shows `On`, `Needs a refresh`, `Payment needed`
  or `Off`, with a single **Turn on** / **Fix now** / **Refresh now** action.
  Billing comes from the creator's newest HBD payment to the provider product
  and shows the paid-through date plus a link to the provider listing.
- **Self-hosting.** The bundle download, passphrase and operator handoff stay
  under **Relay details**; they never block the managed path.

## Operator console

`/relays/operator` is a read-only view for the account that runs the relay or
publishes its provider listing. It joins the relay account's on-chain
`vault_relay` status (health, uptime, capacity, per-blog certificate, active
period, stored bundle period, pre-issued periods and queued grants) with the
provider's matched HBD payment history. The
payment match uses the same JSON memo product rule as the portal, scans a bounded
400-day window, and never writes billing state. A tenant with no matched payment
may be comped or paid by another account; the portal remains the authority for
grace and suspension. The console also distinguishes relays using public-key
bundle encryption from legacy shared-passphrase uploads.

## Compatibility with the relay repository

The app, this protocol companion and relay **main after v0.2.1**
(<https://github.com/ausbitbank/banksia-vault-relay>) are checked against each
other on these points.

| Contract | App | Relay |
| --- | --- | --- |
| Bundle plaintext | `{ keyring, ringKid, ringKey, period, createdAt, ringId?, tierKeys?, periodRings? }`; all periods `YYYY-MM`, keys 32-byte base64url; `periodRings[period] = { ringKey, ringId }`; `tierKeys[tier] = { kid, keyring, ringKid, ringKey, ringId?, periodRings? }` | `src/bundle.ts#validateBundlePlaintext` requires the same; `member` is rejected inside `tierKeys` |
| Named-tier relay | Passes `vault.tierKeys`; bulletin `tierKeyrings[tier]` with AAD `banksia.vault.keyring.v1\|blog\|period\|tier` | Seals every bundle tier, wraps the product tier with its ring key, and fails closed when missing. Relay v0.2.x before this addition ignores `tierKeys`, so it stays member-only. |
| Bundle envelope | `banksia.vault.relay@2` P-256 ECDH + HKDF-SHA256 + AES-GCM to the relay `bundle_key`; v1 `banksia.vault.relay@1` PBKDF2 fallback; optional `comp: "gzip"` | Accepts v1 and v2; v2 requires `RELAY_BUNDLE_PRIVATE_KEY`; bounded 1 MiB decompression |
| Portal claim | `POST /api/claim { blog }`; `200 { ok, token }`, `404` no payment, `409` Vault/capacity | `deploy/relay-portal/server.mjs` |
| Portal upload | `POST /api/upload { token, bundle }` for v2 (no passphrase); v1 also sends `passphrase`; one use; `409` when used | Same server; worker decrypts v2 with its private key and stores only the relay posting WIF in a 0600 tenant secret, then reloads the relay |
| Custom container | Provider listing; portal reads `blog.vault.container` | Token, inbox request and relay config preserve it |
| Status metadata | `posting_json_metadata["banksia.io"].vault_relay` v1 with `relays[].bundle_key`, `bundle_period`, `preissued_periods` | `src/status.ts` publishes the same shape |
| Certificate | 365-day default, revocable; signing payload `banksia.vault.delegation.v1\|…` | Accepts any valid window; repo recommends 90 days for a smaller blast radius |
| Delegated bulletin | v1/v2 payload, `keyringHash`, `certHash`, exact delegate key, `shardAlg: 2` above 256 shards | `src/bulletin.ts` uses the same payload, shard tuple and wide index |
| Active period / stale bundle | Pre-issued next period is uploaded with `periodRings`; active period is the current UTC month when the bundle has its key and ring | Selects current period from `periodRings` or `ringKid`, filters `kid <= active period`; `allowStaleBundle` remains for legacy bundles |

The relay repository recommends a 90-day certificate. Banksia issues 365 days by
default because the certificate is revocable in one click and renewal is now
automatic; the relay accepts either window, so this is a policy difference, not
an interoperability one. A custom `vault.container` is read from the creator's
on-chain settings by the managed portal and written into the relay config; the
self-hosted handoff adds `--container` when it is not `banksia-vault`. The relay's
`run` also requires a public portal URL, so the operator must pass
`--portal-url` (or set `PORTAL_URL`). The handoff enables
`--allow-stale-bundle`; this matches lazy rotation because an approved bundle
stays usable across a month boundary until the next publish uploads a new one.

## Rollout

This companion change is additive and must be deployed only with operator
approval. The relay itself lives at
<https://github.com/ausbitbank/banksia-vault-relay>, and the self-hosted relay is
optional. The paid hosted-service path and phased automation plan are in
[`vault-relay-hosting.md`](vault-relay-hosting.md).
