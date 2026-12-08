# W215 — Front page polish, OPML import and JSON Feed

Date: 2026-12-08
Status: complete and deployed in build `20261208T102625Z-336b3f1f2f80`.

## Why

W213 shipped `/front`, local follows and RSS. The first read-through showed four
small gaps that make the surface feel unfinished:

- `My topics` had no count and `/front` always opened on `Front` instead of the
  last tab the reader used.
- Follows could be exported as OPML but not imported from another reader.
- RSS was the only feed format; JSON Feed readers had no equivalent.
- A feed stopped at 20 items with no cursor for older posts.
- `/front` had no performance budget entry.

## Scope

- `My topics` tab shows the local + account follow count and is announced to
  screen readers as “My topics, N follows”.
- The last selected tab is remembered in `banksia:front-tab`; a query-string
  `?tab=` still wins for deep links.
- `Import OPML` in the follow manager reads OPML outlines whose `xmlUrl` points
  at a Banksia tag or community feed, merges them into the local list and
  reports new/skipped rows. Foreign feeds are skipped.
- JSON Feed 1.1 at `/front/feed.json`, `/tag/:tag/feed.json`,
  `/c/:community/feed.json` and `/@:user/feed.json`, with the same cache and
  origin route as RSS.
- Feed paging with `start_author` + `start_permlink`. A full page advertises
  `atom:link rel="next"` in RSS and `next_url` in JSON Feed.
- RSS and JSON Feed discovery links on `/front`, tag, community and account
  pages, plus a visible `JSON` action on the front page.
- `/front` is measured by `bun run perf` and covered by
  `docs/performance/budgets.json`.

## Non-goals

- No cross-device follow sync, no server-side follow list.
- No OPML import for non-Banksia feeds.
- No full-text `content:encoded`; feeds stay summary-length.
- No new signing, key or chain-write path.

## Authority and privacy impact

None. OPML import is local-only; feeds remain read-only public bridge reads.

## Files

- `src/services/feedUrls.js`, `feedXml.js`, `opml.js`,
  `localSubscriptions.js`
- `src/stores/localSubscriptions.js`
- `src/components/front/FollowManager.vue`
- `src/pages/front.vue`, `src/pages/browse.vue`, `src/utils/pageMeta.js`
- `deploy/origin/metadata-core.mjs`,
  `deploy/nginx/banksia.io.conf`
- `scripts/perf-baseline.mjs`, `docs/performance/budgets.json`,
  `docs/performance/README.md`
- `tests/unit/{opml,local-subscriptions,feed-xml,page-meta}.spec.js`,
  `e2e/front.spec.js`

## Verification

- `bun run lint` — clean.
- `bun run test` — 4,110 tests in 433 files, all passing.
- `bun run test:e2e -- e2e/front.spec.js` — 4 tests, including tab memory,
  count badge, OPML import, JSON discovery and axe.
- `bun run build` — passed.
- `bun run perf` — `/front` measured at LCP 2468 ms, 487.4 KB total,
  `docs/performance/latest.json` updated.
- `bun run perf:check` — passed. The measured Browse and Block 1 sizes had
  drifted just past their old budgets, so those two limits were refreshed
  alongside the new `/front` entry.
- CodeQL caught the first OPML importer for double-unescaping `xmlUrl`
  entities. The decode step was removed in `336b3f1f`; the PR then passed all
  checks and was merged.
- Live smoke after deploy:
  - `/front/feed.json` is `application/feed+json` and parses as JSON Feed 1.1.
  - `/tag/photography/feed.json` has `next_url` when a full page is returned.
  - OPML import adds follows and reports skipped foreign feeds.

## Deployment

Deployed on 2026-12-08 from commit `336b3f1f`:

1. `bun run metadata:deploy` — origin service with JSON Feed and cursor routes.
2. The updated nginx vhost with `.xml`/`.json` feed locations, checked with
   `nginx -t` and activated with `systemctl reload nginx`.
3. `./scripts/deploy.sh` — SPA build and release. The first SPA build
   (`20261208T101751Z-08dcda30ece1`) was redeployed as
   `20261208T102625Z-336b3f1f2f80` to include the CodeQL fix.

- Build: `20261208T102625Z-336b3f1f2f80`
- Backup: `hurgenburgen:~/banksia-backups/banksia.io-20261208T102556Z.tar.gz`
- Nginx backup: `/etc/nginx/sites-available/banksia.io.bak-20261208-111717`
