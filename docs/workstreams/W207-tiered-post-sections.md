# W207 — Tiered post sections

Date: 2026-12-06
Status: implemented, relay-compatible and deployed.
Depends on: W197 (tier isolation), W198 (relay tier bundle), W206 (membership
levels).

## Scope

Let one post carry several encrypted sections, each assigned to a membership
tier. A higher tier inherits lower-tier sections; a reader with a patron grant
gets both the `member` and `patron` entries for that purchase.

This is the first creator UI and post format for named tiers. Media encryption,
per-section comments/reactions and archive re-encryption remain out of scope.

## Post format

`json_metadata.banksia_vault` stays versioned. Existing posts remain `v: 1` with
one `ct` or `parts` payload. Tiered posts use:

```json
{
  "v": 2,
  "mode": "section",
  "alg": "A256GCM",
  "sections": [
    {
      "id": "main",
      "tier": "member",
      "kid": "2026-12",
      "iv": "…",
      "ct": "…",
      "hash": "sha256:…",
      "bytes": 1234
    },
    {
      "id": "patrons",
      "tier": "patron",
      "kid": "2026-12",
      "parts": ["post-patrons-vault-1"],
      "hash": "sha256:…",
      "bytes": 4567
    }
  ]
}
```

- Section `id` is `[a-z0-9][a-z0-9_-]{0,31}` and unique within the post.
- A section is inline (`iv` + `ct`) or carried by companion comments (`parts`).
- Each section has its own tier, kid, hash and byte count.
- The public teaser stays in the post body before the lock marker. Whole-post
  mode keeps the title/body as the public shell and encrypts every section.
- Content AAD is
  `banksia.vault.content.v2|blog|permlink|kid|mode|tier|section`. Moving a
  ciphertext to another tier or section fails the AES-GCM tag check.
- Existing v1 readers reject v2 as unsupported; new readers accept both.

## Creator vault and products

- `ensureTierKeys(vault, tiers)` adds a key set for each named level without
  rotating existing keys. `member` stays in the top-level vault fields.
- Vault settings has **Create missing level keys**, which requires the vault
  passphrase and reports when a relay bundle must be re-exported.
- Each level product declares `tier: <level id>` and
  `inherits: [lower tiers]`. The default `member` product inherits nothing.
- The composer keeps the marker-based premium body as the default `member`
  section and adds optional tier sections with their own heading and tier.
- Publishing encrypts each non-empty section with that tier's current content
  key. Missing tier keys stop the publish with a settings link/instruction.

## Creator composer

- Turning on the paid-post toggle inserts the lock line at the cursor/end, so
  the writer can keep typing the paid part immediately.
- A two-part meter shows **Free preview** and **Paid part** word counts.
- The primary panel says “Write a public intro, then add the part only paying
  members can read.” Protocol terms and the vault kid stay out of the main flow.
- “Start paid part here” moves the lock line. Whole-post paid mode lives under
  **Advanced post options**.
- Higher-tier extras are collapsed behind **Add a bonus section for a higher
  tier**, with friendly tier labels and example placeholders.
- The preview is labelled **What members will see** and says nothing has been
  published.
- The publish checklist uses “Paid post” and reports ready/split/unlock states
  without byte counts in the main flow.

## Readers

- The vault store resolves a grant entry for every tier named in the post.
- It decrypts accessible sections and returns locked sections separately.
- `VaultTieredSections` renders unlocked sections in order and a lock card for
  each higher tier, with a direct subscribe link for that level.
- A reader with only `member` sees member sections and a locked patron card.
- A reader with a `patron` purchase receives member + patron entries from the
  issuer, so inherited sections unlock too.
- Owner preview decrypts every section with the creator vault.

## Relay

- A relay may watch products with different tiers as long as they share one
  container.
- Product metadata carries `tier` and optional `inherits`.
- A verified payment stores its tier set. The relay builds one entry per tier,
  wraps each tier's ring key from the bundle, and fails closed if a tier key set
  is missing.
- Existing grants without `tiers_json` fall back to the payment's plan tier.
- `doctor` reports every product tier and checks the bundle has all required
  key sets.

## Compatibility

- New posts are `v: 2`; old readers show them as unsupported until upgraded.
- Old posts remain readable; no re-encryption is needed.
- A creator adding tiers must create level keys, republish the affected level
  products and re-export the relay bundle.
- Existing subscribers keep their current grants. Re-issue after switching a
  level to a new tier so the new tier entries reach them.
- The relay must be updated before a creator enables tiered sections.

## Verification

- App: `bun run test:fast` — 3,836 passed; `bun run build` succeeded.
- App: `bun run test:e2e -- e2e/blog.spec.js` — 44 passed.
- App: focused composer E2E — paid part auto-lock + bonus tier section passed.
- Relay: `npm test` — 121 passed; `npm run build` succeeded.
