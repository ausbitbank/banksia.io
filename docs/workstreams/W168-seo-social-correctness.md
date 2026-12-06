# W168 — SEO and social correctness

Date: 2026-12-02
Status: implemented, verified and deployed

## Scope

Audit and fix the highest-value issues in the existing metadata stack: the apex
post/blog canonical duplicate from roadmap section 8, OG/Twitter image handling,
sitemap inclusion and exclusion, robots rules, and Article/Product structured
data. No nginx, signing, payment or authority changes.

## Canonical policy

The open question in `docs/ROADMAP.md` section 8 was whether
`banksia.io/@author/permlink` should canonicalise to the claimed blog at
`<account>.banksia.io`. The chosen policy is conservative:

1. **The apex URL is self-canonical by default.** Unclaimed blogs, hidden
   posts, comments, Vault containers, HOM products and API failures keep
   `https://banksia.io/@author/permlink` as the canonical. The apex page never
   points at a blog that is not explicitly claimed and indexable.
2. **A claimed blog becomes canonical only when it publishes that exact post.**
   The author must own the blog, the post must be a top-level article, and it
   must pass the blog's own visibility rules (`hiddenPosts`, `hiddenTags`) plus
   the owner/contributor/community policy. The target is the stable
   `<account>.banksia.io` URL, including the `/p/` fallback for reserved or
   dotted permlinks.
3. **Contributor posts keep the apex canonical.** A post can appear in several
   blogs (the author's blog, a curator's blog, a community), so the apex has no
   single blog URL to prefer. Choosing one blog for an apex author URL would
   only move the duplicate, not remove it.
4. **A declared custom domain is not trusted from chain data alone.** Custom
   domains are a paid, separately verified entitlement, so the canonical target
   stays on `<account>.banksia.io`. A custom-domain blog still self-canonicalises;
   suppressing that third URL needs a registry-aware canonical and is tracked as
   remaining work.

The same decision is applied in two places: the origin metadata service (the
first response for crawlers and link previews) and the apex SPA post page (so a
client-side navigation cannot overwrite the server canonical). The shared rule
lives in `src/services/blogPostPolicy.js`; the blog route, RSS, sitemap, apex
canonical and SPA all use it instead of a fourth copy of the filter.

## Behaviour

- **Apex post metadata** now reads the author account after the post. When the
  author's claimed blog publishes the post, `link rel="canonical"`, `og:url`,
  the Article `url` and `mainEntityOfPage.@id` all use the blog URL. A missing
  account read fails open to the self-canonical apex URL.
- **Blog post metadata** keeps its existing self-canonical blog URL. The
  canonical is now carried through the head rewriter as one value so `og:url`,
  the canonical link and JSON-LD cannot disagree.
- **Sitemap**: a claimed blog configured with a community now includes that
  community's visible posts in both RSS and the sitemap, matching the archive.
  Enabled portfolio and shop pages are listed; disabled sections are not.
  Unclaimed blogs still return 404 for the sitemap; their feed is served with a
  `noindex` header, and hidden posts/tags, Vault containers and products stay
  excluded.
- **Robots**: unchanged and verified — claimed blogs allow crawling and point at
  their sitemap; unclaimed previews disallow everything. Apex robots keeps the
  site sitemap.
- **OG/Twitter and structured data**: the canonical/`og:url`/JSON-LD mismatch on
  apex posts is fixed. Article JSON-LD now carries an explicit `url`. Product
  JSON-LD keeps the honest HIVE/HBD ticker and schema availability mapping; no
  correctness defect was found there.

## Components

| Area | Files |
| --- | --- |
| Shared blog publication and canonical rule | `src/services/blogPostPolicy.js` |
| Origin metadata service | `deploy/origin/metadata-core.mjs` |
| Apex post page metadata | `src/pages/post.vue` |
| Unit coverage | `tests/unit/blog-post-policy.spec.js`, `tests/unit/metadata-server.spec.js`, `tests/unit/blog-metadata.spec.js`, `tests/unit/apex-post-meta.spec.js` |

## Authority and privacy

- No signing, wallet, queue or payment code changed. No key or secret is read
  or stored.
- The apex metadata path adds one public `condenser_api.get_accounts` read so it
  can see the author's on-chain claim. The existing five-minute metadata cache
  bounds the cost, and a failed read falls back to the apex canonical.
- Canonical targets are constructed from validated Hive account names and
  permlinks through the existing `blogHost` helpers, then HTML-escaped. No
  chain-controlled string is interpolated into an attribute unescaped.
- No new outbound link is rendered, so `noopener noreferrer` behaviour is
  unchanged.

## Verification

- `bun run lint` — clean (ESLint, theme-token check, ARIA label check).
- `bun run test` — **326 files, 3063 tests passed**.
- `bun run build` — succeeded. Combined build id
  `20261202T104609Z-7fa8d51e8f17`.
- `bun run test:e2e:full` — **297 passed, 0 failed, 0 flaky**.
- `bun run perf` / `bun run perf:check` — the canonical policy adds about
  2.3 KB to the post route. The post budget was refreshed from the measured
  build with the repo's usual ~5 KB headroom (`routeJsKb` 390, `jsKb` 533) and
  the dashboard was regenerated. All other budgets were unchanged.
- `node scripts/prerender.mjs` — 40 metadata shells written, including the
  `__meta.html` SSI template. Inspected `search.html` (noindex, no canonical),
  `blocks.html` (self-canonical) and `index.html` (self-canonical).
- `E2E_PORT=4212 bun run test:e2e -- e2e/blog.spec.js` — 31 passed, 3 failed.
  The three failures are the blog-host specs that hardcode
  `http://alice.localhost:4173/` while this run serves the app on 4212; they
  fail with `ERR_CONNECTION_REFUSED` before any assertion. The same suite passed
  31/31 of the remaining blog tests, including post metadata, visibility, shop
  and Vault flows.
- No axe pass: this change edits `<head>` metadata only and does not change
  reading-route markup.

## Deployment

- Coordinator gate on the combined tree: `bun run lint` clean, **3,063 unit
  tests across 326 files**, build succeeded, `bun run test:e2e:full` **297
  passed**, `bun run perf:check` passed after the documented post-route budget
  refresh.
- Live build: **`20261202T105729Z-8236a6ab6bb1`**.
- The origin metadata sidecar was rebuilt and restarted separately with
  `bash scripts/deploy-metadata.sh`; the SPA deploy alone does not update it.
- Backup: `hurgenburgen:~/banksia-backups/banksia.io-20261202T105708Z.tar.gz`.
- Rollback:
  `./scripts/rollback.sh ~/banksia-backups/banksia.io-20261202T105708Z.tar.gz`.
- Live smoke: fresh apex posts such as
  `/@ausbitbank/looks-words-and-sats-20261123t114607z` now canonicalise to
  `https://ausbitbank.banksia.io/...`, while the already-cached
  `/@ausbitbank/hive-recovery-guide` keeps the old self-canonical until its
  five-minute nginx cache entry expires. The metadata container itself returns
  the blog canonical immediately. The blog host remains self-canonical.

## Remaining work

- Custom-domain canonical: when an owner's verified custom domain is active, the
  subdomain and apex should probably defer to it. That needs the registry status
  inside the canonical decision and is deliberately not inferred from the
  chain's `customDomain` field.
- `e2e/blog.spec.js` still hardcodes `http://alice.localhost:4173/` for the
  blog-host checks, so a targeted run on `E2E_PORT` other than 4173 fails. The
  full gate and default targeted runs pass; parameterise those host URLs in a
  test-only follow-up.
- Contributor posts visible in a curator's blog still have two URLs (apex and
  the curator's blog) because the apex has no single preferred blog. A future
  explicit "canonical blog" or cross-blog alternate policy would be needed.
- Apex posts are not in the static sitemap; the blog sitemap is the crawler
  surface for claimed blogs.
- Blog products are indexable on the blog host but not listed individually in
  the blog sitemap. Portfolio/shop index pages are now included when enabled.
- Owner-supplied `ogImage` URLs are assumed to be 1200×630 PNG when the metadata
  service emits image dimensions/type. Generated cards meet that shape; a
  manually pasted non-PNG image would carry a wrong type hint.
- OG/Twitter image `alt` text is not emitted yet.
