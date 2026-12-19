# W206 — Membership levels, paywall chooser and studio metrics

Status: **implemented, relay-compatible and deployed.**

This slice adds optional membership levels to Banksia Vault and finishes the
creator-studio pass. It deliberately ships **support levels**, not content-tier
encryption: every level unlocks the same members-only posts, and a higher price
buys the benefits the creator lists. Per-tier content keys remain a separate
protocol project.

## Scope

### Vault schema

- `blog.vault.plans` is an optional array of up to three levels.
- The first level is the default and is mirrored into the legacy top-level
  `product`, `container`, `price`, `recurrence`, `executions`, `archive`,
  `productTitle`, `productDescription` and `benefits` fields.
- A legacy vault without `plans` still reads as one default `member` level.
- `vaultPlanList`, `vaultPlanPermlink` and `vaultPlanProductRef` are the shared
  helpers for readers, the dashboard and the settings editor.
- The public vault byte budget rises from 1,200 to 4,000 bytes so three levels
  with short benefits fit. The blog object still shares the 12 KB budget.

Files:

- `src/config/blog.js`
- `src/services/vaultSettings.js`
- `tests/unit/vault-settings.spec.js`

### Settings editor

- New creators start with three example templates: **Simple**, **Two tiers**
  (Membership + Superfan) and **Three tiers** (+ VIP). Each applies a name,
  description, benefits and monthly prices without publishing anything.
- The existing offer fields remain the default tier. The primary flow hides
  ids, payment counts and renewal hours under advanced options.
- Copy is aimed at Patreon-style creators: short benefits, HBD ≈ USD examples,
  and a plain-language explanation of what happens when memberships go live.
- Up to two additional tiers can be added, each with a name, price, benefits
  and an on/off toggle. New tiers start from example names and prices.
- Saving publishes one HOM product per enabled tier and one shared access
  container. The default tier keeps the `membership` permlink; others use
  `membership-<id>`.
- Extra tier keys are created from the vault passphrase during the first
  multi-tier launch, or from **Extra tier keys** after adding a tier later.
- A published tier keeps its id so its product address cannot silently change.

File:

- `src/components/blog/VaultSettings.vue`

### Relay compatibility

- The relay accepts every enabled level product through repeated
  `--product <author/permlink>` flags (or `products: [...]` in its config).
- The operator handoff in the Vault dashboard now includes all level products.
- The relay verifies payments against the product named in the memo and still
  publishes one bulletin into the shared container with the `member` tier.
- Relay versions before multi-product support must be upgraded before a creator
  enables a second level; otherwise only the default product is watched.
- A level published by an older app build may still declare
  `banksia-vault-<id>`. Re-save/re-publish the levels after upgrading so every
  product declares the shared container.

### Reader surfaces

- `BlogMembershipCallout` lists all enabled levels with their price and cadence
  and links each to `/subscribe?blog=…&product=…`.
- `VaultPaywall` accepts the same list and shows a level chooser. The locked
  section forwards the chosen level to `BlogPost`, which routes to the matching
  subscribe product.
- A legacy single-level vault renders the original single price card.

Files:

- `src/components/blog/BlogMembershipCallout.vue`
- `src/components/blog/VaultPaywall.vue`
- `src/components/blog/VaultLockedSection.vue`
- `src/pages/blog/BlogPost.vue`

### Dashboard aggregation

- The Vault dashboard loads every configured level product.
- Subscriber rows are merged by reader key/account, keeping the newest payment.
- Payments are merged by transaction id across levels.
- MRR, active members and the new-member metric therefore include every level.
- Grant issuance still uses the default level and the shared `member` content
  tier; support levels do not change what a reader can decrypt.

File:

- `src/pages/blogVault.vue`

### Studio pass

- Blog settings' **Your studio** cards show live membership price/cadence,
  custom domain and newsletter state.
- The dashboard adds **New members this period**, counting first-time payers
  only.

## Authority, privacy and payment impact

- No new signing or custody path. The claim/product operations remain ordinary
  posting-key `comment` operations.
- The product post remains the source of truth for amount, currency and
  recurrence; display fields are hints.
- All levels use the `member` content tier, so existing keyrings, bulletins and
  reader grants keep working.
- No API keys or private material are added to public metadata.

## Verification

- `bunx vitest run tests/unit/vault-settings.spec.js tests/unit/vault-product.spec.js tests/unit/vault-payments.spec.js tests/unit/vault-dashboard.spec.js` — 110 tests pass.
- `bun run test:fast` — 3,825 passed, 52 slow skipped.
- `bun run test:e2e -- e2e/blog.spec.js` — 44 passed, including a two-level
  membership callout and the updated showcase.
- `bun run build` — succeeded.
- Relay: `npm test` — 109 passed; `npm run build` — succeeded.

## Limits and follow-ups

- W206 shipped these as support levels. **W207** adds optional per-tier post
  sections and inherited tier grants, so a level can now act as a content tier.
- All levels still share one access container. The relay supports multiple
  products with different tiers after the W207 relay change.
- The dashboard shows active members, recurring revenue and next renewal per
  level.
- A published level id is immutable; changing it requires a new level.
- A live two-level setup should be smoke-tested with two product posts before
  the feature is advertised.
