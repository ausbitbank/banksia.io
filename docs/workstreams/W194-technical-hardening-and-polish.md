# W194 — Technical hardening and polish

Date: 2026-12-05
Status: implemented and verified locally; deployment needs the normal SPA,
nginx and metadata-sidecar steps.

## Scope

The second pass after W193 closes the remaining engineering items that do not
need a hardware wallet or a live payment smoke:

- deterministic account reads in the flaky E2E specs
- compose route weight for members-only tooling
- honest metadata for block, transaction and proposal URLs
- a permanent redirect from the legacy `hive.ausbit.dev` host
- content-language `hreflang`
- a broader axe theme matrix and the contrast fixes it exposed
- automatic portfolio inclusion for the composer flag
- a repeatable post-deploy SEO checker and operator runbook

## E2E determinism

`e2e/hive-fixtures.js` provides `mockHiveAccountReads(page, …)`: it intercepts
the configured Hive API hosts and fulfils account, profile, global-properties,
account-post, history and delegation reads with realistic fixtures. Unmatched
methods fall through to the normal route, so block, market, feed, community and
post tests keep their live behaviour.

Applied to the signed-in dashboard widgets, the wallet transfer flows and the
profile-skin test. Proposal reads also get a deterministic fixture for the
governance vote flow. The skin test no longer rewrites a live `get_accounts`
response; it injects a static account with the test skin metadata, so a public
node returning HTML can no longer make it throw.

The fast functional lane now captures failure screenshots but no traces; trace
artifacts were racing with the results-directory cleanup across four workers and
masking real errors with an `ENOENT` on context close. The full release config
keeps traces and retries.

## Compose weight

`src/pages/compose.vue` now loads the unlock, bulletin, creator-key, relay and
relay-sync modules through one cached `loadVaultTools()` only when a writer
unlocks or publishes members-only content. The statically reachable compose
graph drops from **344,282 B gzip / 89 chunks** to **315,835 B gzip / 81
chunks** (−28,447 B, ~8.3%). Modules used by synchronous render-time computed
properties (`vaultCompose`, `vaultPayload`, `vaultSession`, `vaultSettings`,
grammar helpers) and the dictation controller stay static for correctness.

A failed vault-tool import clears the cache and surfaces an honest toast; relay
syncing remains best-effort so it cannot block publishing.

## Entity metadata

The origin metadata service now handles `/b/:num`, `/tx/:id` and
`/proposals/:id`:

- block existence via `condenser_api.get_block_header`, with the real timestamp
  and signing witness
- transaction existence via `condenser_api.get_transaction`, with block and
  operation count
- proposal existence via `database_api.find_proposals`, with subject, creator,
  status and daily pay

Found entities get a canonical URL and `WebPage` + `BreadcrumbList` JSON-LD.
Confirmed misses and RPC outages return the existing 200 noindex shell. Nginx
proxies these paths to the service instead of synthesising a title from the URL.
Hive-Engine token shells remain synthetic but now send
`X-Robots-Tag: noindex, follow` with the shared security headers re-included.

## Legacy host

`hive.ausbit.dev` now returns a single permanent 301 to
`https://banksia.io$request_uri` on both TLS and port 80, consolidating link
equity and analytics on the apex. `verify:deploy` already accepts 301 for the
legacy host.

## Content language

`setPageMeta` accepts `language` (default `en`), emits `hreflang` for that
content language plus `x-default`, updates `og:locale`, clears stale hreflang on
navigation and removes it on noindex pages. Post pages pass the post's
`json_metadata.language` and add `inLanguage` to the Article JSON-LD. The static
shell advertises `en` and `x-default`.

Locale-prefixed URLs remain a separate routing project; hreflang here describes
the single URL that exists rather than inventing translations.

## Accessibility

The axe matrix now covers `hive-light`, `paper-ink`, `solarpunk` and
`honeycomb` on `/`, `/created` and `/@ausbitbank` at desktop and mobile widths.
It exposed three real failures:

- Solarpunk primary/link `#2f7d4f` on the cream background was 4.41:1; the
  primary, positive and link colours are now `#2b7449` (≥4.9:1).
- Honeycomb `--c-text-faint` was 3.44:1 on the lightest card surface. Derived
  `text-subtle`/`text-faint` and the `*-soft` status colours now repair against
  `surface-3`, not the base surface, in every theme.
- The HBD peg badge used semantic text on a 14% tint and fell below AA in the
  light themes; its label now uses body ink with a semantic border/wash.

All four theme matrices pass axe at desktop and mobile widths.

## Portfolio flag

The composer already wrote `portfolio: true`; the blog portfolio ignored it.
Flagged posts from the blog feed are now merged after the explicit settings
entries (newest-first, deduplicated, capped at 12). Blog settings explains the
behaviour.

## SEO checker and runbook

`bun run seo:check` runs `scripts/check-seo-surfaces.mjs`: robots sitemap
entries, both sitemaps, account-subfeed noindex header, unknown-account noindex
shell and tagged-post canonical. `docs/runbooks/seo-post-deploy.md` documents the
checker, Cloudflare purge URLs, Search Console submissions and CSP/analytics
monitoring.

## Verification

- `bun run lint` — clean (one pre-existing `market.js` warning).
- `bun run test` — 393 files, 3,616 tests passed.
- `bun run build` — succeeds; both sitemaps and the home snapshot are written.
- `bun run seo:check` — all six checks pass against the live site.
- `dashboard.spec.js` + `actions.spec.js` + `themes.spec.js` — **75 passed**
  (two consecutive clean runs after the fixtures and trace change).
- Theme axe matrix — **4/4 themes passed** on `/`, `/created` and
  `/@ausbitbank` at 1440px and 390px.
- Vault locked-post JSON-LD check — passed after the post page's JSON-LD
  array/BreadcrumbList change.
- `bun run perf:check` — all budgets pass; compose total is 574.8 KB
  (was 600.8 KB).
- Compose graph measurement as above.

## Deployment notes

1. Deploy the SPA build as usual.
2. Apply the nginx vhost and reload (legacy 301, entity proxy locations, token
   noindex, thin-account noindex from W193).
3. Restart the origin metadata sidecar for the entity checks and noindex shells.
4. Run `bun run seo:check` and follow `docs/runbooks/seo-post-deploy.md`.

## Known limits

- Locale-prefixed URLs and a language switcher that changes the URL are not
  implemented; only content-language `hreflang` is.
- Hive-Engine token existence is not checked server-side; token shells are
  noindexed instead.
- The remaining optional features (composer WYSIWYG/gallery, on-chain
  moderation lists, Vault tiers/encrypted media, shop escrow, blog side nav)
  are larger product workstreams and are not part of this pass.
- The legacy `hive.ausbit.dev` host is compatibility-only. The origin 301s `/`
  and every non-`@` path; Cloudflare keeps its managed challenge on literal
  `@` paths, so legacy account/post URLs are neither advertised nor indexed.
  This is intentional: all canonicals, sitemaps, robots, RSS and Open Graph
  URLs point at `banksia.io`, and the legacy host should not accumulate SEO
  signals. No action is required unless the host is retired.
- No hardware-wallet, Lightning or account-creation live smokes were run.
