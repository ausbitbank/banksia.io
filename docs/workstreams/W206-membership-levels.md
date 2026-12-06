# W206 — Membership levels, paywall chooser and studio metrics

Status: **implemented in the working tree; not deployed or live-smoked.**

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

- The Vault settings card has a **Membership levels** section.
- The existing offer fields remain the default level.
- Up to two additional levels can be added, each with a name, id, price,
  cadence, payment count, archive access, benefits and an on/off toggle.
- Saving publishes one HOM product and one access container per enabled level.
  The default level keeps the `membership` permlink; others use
  `membership-<id>`.
- A published level keeps its id so its product address cannot silently change.

File:

- `src/components/blog/VaultSettings.vue`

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

- `bunx vitest run tests/unit/vault-settings.spec.js tests/unit/vault-product.spec.js tests/unit/vault-payments.spec.js tests/unit/vault-dashboard.spec.js` — 108 tests pass.
- `bun run test:fast` — 3,822 passed, 52 slow skipped.
- `bun run test:e2e -- e2e/blog.spec.js` — 44 passed, including a two-level
  membership callout and the updated showcase.
- `bun run build` — succeeded.

## Limits and follow-ups

- Levels are **support levels**, not content tiers. A `patron` post cannot be
  locked to patron-only readers yet.
- Additional levels share the default `member` grant tier.
- The dashboard aggregates levels but does not yet show a per-level breakdown.
- A published level id is immutable; changing it requires a new level.
- A live two-level setup should be smoke-tested with two product posts before
  the feature is advertised.
