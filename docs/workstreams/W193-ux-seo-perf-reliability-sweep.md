# W193 — UX, SEO, performance and reliability sweep

Date: 2026-12-05
Status: implemented and verified locally; deployment needs the nginx reload and
origin metadata-service restart described below.

## Scope

A broad, low-risk sweep across the four surfaces users and crawlers hit first.
No signing, payment, key-custody, authority or moderation behaviour changed.

- **Crawlability:** a build-generated sitemap, richer social/article metadata,
  breadcrumbs and page-level structured data, and honest handling of unknown
  dynamic URLs.
- **Performance:** an eager/high-priority first feed image, deferred layout and
  dashboard chunks, immutable service-worker caching, and a swap icon font.
- **Reliability:** honest loading/error states where a failed read previously
  looked like success, bounded network calls, visibility-aware pollers and
  guarded storage.
- **Accessibility:** theme-safe contrast, working search keyboard focus, real
  error announcements, a heading hierarchy for feeds, reduced-motion scrolling
  and named dialogs.

## Crawlability

| Change | Files |
| --- | --- |
| Sitemap generated from the prerender route list at build time; 36 indexable routes; noindex/personal routes excluded. A fail-soft recent-posts sitemap (20 newest public articles) is generated separately and advertised in robots.txt. | `scripts/lib/sitemap.mjs`, `scripts/generate-sitemap.mjs`, `scripts/lib/post-sitemap.mjs`, `scripts/generate-post-sitemap.mjs`, `package.json`, `public/sitemap.xml`, `public/robots.txt` |
| `og:image:width/height/alt`, `og:locale`, `article:*` tags (set on articles, removed on navigation), `buildBreadcrumbList()` | `src/utils/pageMeta.js`, `index.html` |
| `WebSite` + `SearchAction` + `Organization` JSON-LD on the home page | `src/pages/Index.vue` |
| `Article` + `BreadcrumbList` on posts; `ProfilePage`/`Person` + breadcrumb on witness pages; `MonetaryGrant` + breadcrumb on proposals | `src/pages/post.vue`, `src/pages/witnessPublic.vue`, `src/pages/proposal.vue` |
| Unknown apex/blog URLs now return a `noindex` shell without the homepage canonical/OG tags, and send `X-Robots-Tag` | `deploy/origin/metadata-core.mjs` |
| Article JSON-LD gains `publisher`, `isPartOf` and a `BreadcrumbList`; account sub-feeds and follower lists are noindex client-side as well as at the edge | `deploy/origin/metadata-core.mjs`, `src/pages/browse.vue`, `src/pages/connections.vue` |
| Blog sitemaps list up to 100 visible posts per account instead of 20 | `deploy/origin/metadata-core.mjs` |
| Tagged post URLs canonicalise to the untagged post; thin account activity views send `noindex, follow` while keeping the shared security headers | `deploy/nginx/banksia.io.conf` |
| Prerender waits for route metadata instead of a fixed sleep | `scripts/prerender.mjs` |

The miss/error shell deliberately stays HTTP 200 so a transient Hive outage
cannot 404 a real account or post. It is marked noindex in both the HTML and the
response header, which removes the duplicate-canonical problem without risking
false 404s.

## Performance

- `postPreview` gained a `priority` prop; the first card in the browse,
  community and home-trending feeds loads eagerly with `fetchpriority="high"`.
- `RecoveryModeBanner` is async in `MainLayout`. `CommandPalette` and
  `KeyboardShortcuts` stay synchronous on purpose: they own input focus and the
  global `?`/shortcut listeners, and deferring their chunks dropped the first
  keys typed after Ctrl+K and after `?` (covered by `e2e/search.spec.js` and
  `e2e/core.spec.js`).
- `WidgetWallet`, `WidgetNotifications` and `WidgetOperations` are async; the
  default-layout widgets stay synchronous.
- The service worker treats content-hashed `/assets/*`, `/statics/fonts/*` and
  `.woff2` as immutable (cache-first, network only on a miss).
- The Material Icons font keeps `font-display: block`: its ligatures would
  otherwise paint the literal icon names before the font arrives.

## Trust and install surfaces

- The web manifest gains an id, language, categories and cold-start shortcuts
  for Search, Wallet and Compose, plus iOS standalone meta tags.
- `/.well-known/security.txt` publishes the private reporting contact,
  canonical location, policy and expiry.

## Reliability

- `withdrawRoutes` distinguishes loading, failure and a genuinely empty list,
  with Retry.
- `rc` keeps an error/retry shell instead of disappearing and guards an empty
  `rc_accounts` response.
- CoinGecko search/forex, the home market card, the Hive Open Market discovery
  probe and the About build panel all use bounded `AbortController` reads.
- SmartLock storage access is guarded; a module-load failure raises one visible
  warning instead of failing silently.
- Domain and community pollers use the shared visibility-aware, no-overlap
  `pollWhileVisible` helper.
- Lightning clipboard copy reports failure; `/token/:token` validates the route
  parameter and shows an explicit empty state.
- `docs/ROADMAP.md` no longer claims `/create/batch` delegation and the
  apex/blog canonical policy are open; both are implemented.

## Accessibility

- Account headers use `--c-text` without a cover image and keep the white/scrim
  treatment only when a cover exists.
- Search arrow keys focus the result's real button, Enter opens the highlighted
  row, and a failed search is announced as an error with Retry instead of
  "No results".
- Primary buttons, chips and the 404 search action use `--c-on-primary`
  instead of hard-coded black; a global rule also catches primary `q-badge`s
  while leaving fixed amber/orange/green badges on black ink.
- `DataNotice` uses the full semantic warning/negative/link colours for text
  (the `*-soft` tokens are background tints and fell below AA as text in the
  light themes), and its action no longer uses a fixed palette colour.
- Global feeds get a labelled section and an `sr-only` `h2` before the card
  `h3`s.
- `src/utils/scroll.js` respects `prefers-reduced-motion` (and the app's
  `data-motion="reduced"` opt-out); the router, account metadata and post
  heading/comment jumps use it.
- The comment composer and the post share/delete dialogs have accessible names.
- Phone toolbar targets are at least 40px; the drawer moves focus in and
  restores it on close.
- Derived `text-subtle`/`text-faint` and the positive/negative/warning `*-soft`
  status colours repair to AA against the surface; the few solid banner
  backgrounds use an explicit low-alpha tint instead.
- The axe gate covers `/created`, `/trending` and a reduced-motion home pass.

## Verification

- `bun run lint` — clean (one pre-existing `market.js` warning).
- `bun run test:fast` — 385 files, 3,529 tests passed.
- `bun run build` — production build succeeded and wrote the new sitemap.
- Targeted Playwright axe runs for `/created`, `/trending`, reduced-motion home,
  `/browse`, `/search`, `/@ausbitbank` and the wallet page passed (run by the UX
  workstream against a local dev server).
- New/updated unit coverage: sitemap, page-meta, nginx metadata, metadata
  server, blog metadata, post preview, withdraw routes, RC tile, home market,
  SmartLock cache and apex post metadata.
- `docs/performance/budgets.json` refreshed by 2–5 KB on the affected routes.
  The growth is the new metadata/scroll/a11y code that ships on every route;
  initial JS, LCP and CLS budgets are unchanged. LCP values remain well inside
  the existing 2.5–4.2 s route budgets.

## Deployment notes

1. `bun run build` now writes `dist/spa/sitemap.xml`; deploy the build as usual.
2. The nginx changes require `nginx -t` and a reload. The thin account-view
   location re-includes `snippets/banksia-security-headers.conf` because a
   location-level `add_header` would otherwise drop the inherited CSP/HSTS set.
3. Restart the origin metadata service so the noindex miss shell and the larger
   blog sitemap take effect.
4. Existing crawler caches may keep the old homepage canonical for a short
   time; the metadata cache TTL is five minutes and the negative cache is 30
   seconds.

## Known limits

- Locale-prefixed URLs and `hreflang` were not added; the interface ships 16
  locales but the URL stays English.
- Block, transaction and token shells are still synthesised from the URL by
  nginx. Missing entities are noindexed client-side only.
- The legacy `hive.ausbit.dev` host still serves the app with a `banksia.io`
  canonical rather than redirecting.
- The full axe matrix for every theme and both variants remains deferred.
