# W131 — Blog custom CSS ergonomics and the Wild Index demo

Date: 2026-11-29
Status: demo implemented; compression and hooks verified

## Why

W86 gave account blogs owner-authored CSS capped at 8,000 characters. That is
enough for a colour swap, not for a site that wants a different information
architecture. A realistic editorial design (fixed rail, full-bleed hero,
asymmetric archive, post and portfolio pages) is closer to 17 KB. Building the
`@banksia-demo` journal made the ceiling visible, so this workstream removes the
ceiling without giving the blog object more of Hive's 16 KB account-metadata
budget.

## Shipped

### Compressed custom CSS

`src/services/blogCss.js` stores CSS as `gz:<base64(gzip(utf-8 css))` inside the
existing `css` field.

- The settings editor accepts up to **48,000 decoded characters**
  (`BLOG_MAX_CSS_DECODED`).
- The stored payload remains capped at **8,000 characters**
  (`BLOG_MAX_CSS`), so the 12 KB blog budget and the 16 KB account-metadata
  budget are unchanged.
- Plain CSS from older clients still validates and renders.
- The blog layout decodes with `DecompressionStream`, caps the expanded output
  at 48 KB, re-runs `sanitizeBlogCss` and only then writes the `<style>`
  `textContent`. The write-side sanitiser is therefore not the only defence.
- A browser without `CompressionStream` can still save a plain stylesheet up to
  the legacy 8 KB cap.
- The settings metre estimates the compressed stored size while the editor holds
  plain CSS.

The Wild Index stylesheet is ~19 KB source and ~6.5 KB stored.

### Stable CSS hooks

- Built-in blog nav links now carry `blog-nav__default`; links added through the
  blog's `nav` setting carry `blog-nav__custom`. CSS no longer needs
  `:nth-child()` guesses to hide or restyle the two groups.
- `.blog-shell` exposes `data-blog-page` (`home`, `post`, `about`, `contact`,
  `portfolio`, `shop`, `not-found`) and `data-blog-layout`.
- `html[data-blog] body` now prefers a `--wi-body` custom property, so a custom
  stylesheet can theme the document background before the shell paints.

### Image resilience

A proxied post-body image now falls back once to its decoded original source when
the chosen transform host cannot fetch it. This was found by loading the demo
with the default `images.hive.blog` proxy: Wikimedia thumbnails were rewritten
to a proxy URL that failed, while card images loaded directly. The fallback
keeps the privacy-preferred proxy whenever it works and only repairs the broken
case. See `src/components/render.vue` and `tests/unit/render-image-proxy.spec.js`.

### Responsive behaviour

The Wild Index stylesheet now has explicit, tested layouts rather than one
desktop composition:

- **>1500px** — fixed rail and the asymmetric 12-column archive.
- **1025–1500px** — fixed rail, two-column archive and a stacked feature card.
- **≤1024px** — the rail becomes a masthead; the two-column archive keeps the
  full viewport width.
- **≤700px** — single column, compact hero, scaled footer wordmark.
- **Short laptop heights (≤760px, ≥1025px)** — the rail and hero vertical
  rhythm compact so the reader does not lose the navigation or the hero links.
- **Wide screens** — content expands to 1800px at ≥1800px and 2200px at ≥2400px.

`bun scripts/blog-demo.mjs --responsive` walks 1920→320px and fails on document
horizontal overflow or a hero title outside the viewport. It found two real
bugs: the unstretched hero link row and the oversized mobile footer wordmark.

### Demo

`demo/blog-banksia-demo/` contains a complete settings object, six posts, a
19 KB stylesheet, public-domain / CC imagery, a local preview harness and
publishing notes. `scripts/blog-demo-data.mjs` serves the built SPA and a
same-origin `/demo-api` JSON-RPC endpoint on `banksia-demo.localhost:4180`,
then injects the demo node and reader settings before the app boots. This works
in Firefox, Chrome and Safari with native window resizing; Playwright is only
used for headless screenshots, axe and the responsive sweep.

## Findings left open

| Finding | Impact | Suggested next step |
| --- | --- | --- |
| No first-paint settings cache | Returning readers see the default theme until the account read finishes | Cache the last normalised settings per host in `localStorage` and seed the store synchronously |
| Compressed CSS needs `CompressionStream` | Safari < 16.4 / Firefox < 113 render no custom CSS for a compressed blog (plain ≤ 8 KB still works) | Bundle a small gzip fallback or ship a plain ≤ 8 KB fallback field |
| Sanitiser strips every backslash and every `data:` string | Breaks valid `content:"\2014"`, `image-set()` and similar CSS | Parse or narrow the escape checks instead of global replacement |
| Remote `url()` requests are not proxied | A blog stylesheet can reveal a reader's IP to any https host | Optional image/font proxy or a host allowlist for `url()` |
| No live CSS preview | Iterating a large design requires publishing or the demo harness | Side-by-side draft preview in `/settings/blog` |
| Layout controls are CSS-only | Rail, footer copy and per-post layouts rely on selectors and DOM order | Add `navPosition`, `footerNote` and per-post layout fields when demand is proven |

## Verification

- `eslint` on the changed files — clean. (A concurrent relay-portal edit has an
  unrelated `no-useless-assignment` warning in the full lint run.)
- `bunx vitest run tests/unit/blog-settings.spec.js tests/unit/blog-css.spec.js`
  — 43 tests pass, including round-trip, malformed payload, decompression cap
  and compressed settings validation.
- `bun run build` — succeeded.
- `scripts/blog-demo.mjs` — encoded CSS renders on the real SPA at
  `banksia-demo.localhost`, desktop and mobile, dark and light.
- E2E adds a gzip-encoded blog host case, a settings round-trip that checks the
  queued `account_update2` contains `gz:` CSS, `data-blog-page` assertions and a
  post page hook check.
- `tests/unit/render-image-proxy.spec.js` covers the proxy-failure image
  fallback.
- The demo was audited with axe at 1440, 1100, 900, 768, 390 and 320px in dark
  mode, and at 1440px in both dark and light; all runs are clean.
- `bun scripts/blog-demo.mjs --responsive` exercises 1920→320px and checks for
  horizontal overflow and out-of-view hero titles.
