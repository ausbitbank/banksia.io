# W213 — Front page, local topic follows and public RSS

Date: 2026-12-08
Status: complete and deployed in build `20261208T082501Z-2ac446c21487`.

## Why

The reader-facing front door was the dashboard (`/`): blocks, prices, witnesses
and market widgets. There was no single "everything on Hive right now" page, a
guest could not curate a feed without an account, and RSS existed only for
account blogs. The r/RedditAlternatives research showed the same asks repeated:
a common front page instead of an opaque algorithm, old-school text-first
reading, local control without a login, and RSS that does not depend on a
platform's policy.

This workstream adds those surfaces without changing the dashboard or the
explorer identity.

## Scope

- `/front` — content-first page with `Front`, `My topics`, `New` and `Top`
  views. `Front` reuses the existing ranked-posts feed; `My topics` merges the
  browser's follows and, when signed in, the communities the account already
  follows on Hive (read-only).
- Local follows for tags and communities, stored in `${localStorage}` under
  `localSubscriptions` as a versioned payload. No account, key or chain write.
- `Manage follows` dialog: add/remove tags and communities, JSON import/export
  and OPML export.
- Follow buttons on tag headers, community headers and the front-page empty
  state. A local follow is clearly labelled "in this browser".
- Public RSS 2.0 feeds: `/front/feed.xml`, `/tag/:tag/feed.xml`,
  `/c/:community/feed.xml` and `/@:user/feed.xml`, with `?sort=` and `?limit=`
  allowlists. Feeds are built at the origin from public bridge reads.
- RSS discovery links on tag, community and account pages, plus visible RSS
  buttons.
- A merged-feed service with a 10-source cap, 4-way concurrency, dedupe by
  `author/permlink`, New/Top sorting and partial-failure reporting.

## Non-goals

- No home-page redirect or rebrand. `/` stays the dashboard.
- No chain-level follow broadcast. Signing in never publishes a local follow.
- No cross-source "trending" score; `My topics` only offers New and Top.
- No Reddit import, onboarding wizard, moderation-pack change or native app.

## Authority and privacy impact

None. Every new surface is read-only or browser-local. The origin feeds read the
same public bridge data as the SPA and hold no keys, accounts or balances.

## Files

- `src/services/localSubscriptions.js`, `src/services/opml.js`,
  `src/services/feedUrls.js`, `src/services/mergedFeed.js`,
  `src/services/feedXml.js`
- `src/stores/localSubscriptions.js`
- `src/components/feed/LocalFollowButton.vue`,
  `src/components/front/FollowManager.vue`,
  `src/components/front/MergedFeed.vue`
- `src/pages/front.vue`, `src/router/routes.js`, `src/layouts/MainLayout.vue`,
  `src/pages/Index.vue`, `src/pages/browse.vue`,
  `src/components/communityHeader.vue`, `src/components/browseContainer.vue`,
  `src/utils/pageMeta.js`, `scripts/lib/sitemap.mjs`, `public/sitemap.xml`
- `deploy/origin/metadata-core.mjs`,
  `deploy/nginx/banksia.io.conf`,
  `deploy/nginx/snippets/banksia-feed-proxy.conf`
- `tests/unit/local-subscriptions.spec.js`, `tests/unit/opml.spec.js`,
  `tests/unit/merged-feed.spec.js`, `tests/unit/feed-xml.spec.js`,
  `tests/unit/page-meta.spec.js`, `e2e/front.spec.js`

## Verification

- `bun run build` — passed; the new route chunk is `front-*.js` (14.3 KB raw).
- Targeted unit specs — 60 tests passed across the five files above (38 of them
  new: local subscriptions 12, OPML 5, merged feed 12, RSS XML 8, page metadata
  1).
- `bun run test` — 4,053 tests in 432 files, all passing.
- `bun run test:e2e` — 292 tests passed; one moderation-settings assertion
  flaked in the parallel run and passed when rerun alone.
- `bun run test:e2e -- e2e/front.spec.js` — 4 tests passed: guest follow
  persists across reload, manager add/remove/OPML export, tag-page follow and
  RSS link, axe clean at 1440px and 390px.
- `bun run test:e2e:full -- e2e/a11y.spec.js -g "axe clean: /front"` — passed at
  desktop and mobile widths.
- `bun run lint` — clean (ESLint, theme tokens, ARIA labels and docs).
- Live smoke after deploy:
  - `https://banksia.io/front` → 200 with the expected title.
  - `https://banksia.io/tag/photography/feed.xml` → 200,
    `application/rss+xml`, one `cache-control: public, max-age=300`.
  - `/front/feed.xml` and `/@ausbitbank/feed.xml` parse as RSS 2.0 with 20
    items.
  - A production Playwright pass followed `#hive` as a guest, saw 20 merged
    cards, reloaded and still saw the follow.

## Deployment

Deployed on 2026-12-08 from commit `2ac446c2` with:

1. `bun run metadata:deploy` — origin service with the feed routes.
2. The nginx vhost and `banksia-feed-proxy.conf`, installed with `install`,
   checked with `nginx -t` and activated with `systemctl reload nginx`.
3. `./scripts/deploy.sh` — SPA build and release.

- Build: `20261208T082501Z-2ac446c21487`
- Backup: `hurgenburgen:~/banksia-backups/banksia.io-20261208T082423Z.tar.gz`
- Nginx backups: `/etc/nginx/sites-available/banksia.io.bak-20261208-092419`
  and `.bak-20261208-092809`.
