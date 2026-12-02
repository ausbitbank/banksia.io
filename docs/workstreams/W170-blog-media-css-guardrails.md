# W170 — Blog media follow-up and owner CSS guardrails

Date: 2026-12-02
Status: implemented and verified locally, deployment pending

## Goal

Finish the blog media follow-up from W165 and give owners an early warning when
their custom CSS makes text unreadable. This pass changes presentation only: no
signing, payment, authority, crypto or moderation semantics changed.

## What changed

### Direct body images on blog posts

The render helper already proxies most post images, but a direct image that
survives (for example, hand-written HTML from an older client) stayed at its
full size. Blog posts now opt into `resizeDirectImages` on the shared renderer:

- a direct `https://` body image with no existing `srcset` gets a display-sized
  proxy copy and 480/800/1200/1600w variants with
  `sizes="(max-width: 720px) 100vw, 720px"`;
- first-party assets, already-proxied images and images that already declare a
  `srcset`/`sizes` are left alone;
- `repairBrokenImage` now understands the newer `<proxy>/<W>x<H>/<url>` resize
  form as well as the older `/p/<base58>` transform, so a proxy failure falls
  back once to the original URL instead of leaving a broken image.

### Portfolio lightbox

The full-screen portfolio viewer now uses the shared `BlogImage` component at
800/1200/1600w instead of loading the raw original. The grid already used the
same component from W165.

### Owner custom-CSS contrast warning

`src/services/blogCssContrast.js` audits the custom stylesheet in the blog
settings editor and warns when a rule sets both a text colour and a background
below WCAG AA (4.5:1). It resolves simple and nested custom properties, supports
hex/rgb()/named colours, strips `!important`, and skips gradients, images,
transparency and alpha colours it cannot judge. Pairs that use variables,
images or gradients are summarised as “cannot be checked automatically” so the
owner knows to verify the live blog. The warning is advisory: saving is never
blocked.

## Files

- `src/services/imageProxy.js` — `decodeResizedImageUrl`,
  `responsiveImageSrcset`.
- `src/services/blogImages.js` — reuses the shared srcset helper.
- `src/components/render.vue` — `resizeDirectImages`, direct-image rewrite and
  resize-URL fallback.
- `src/pages/blog/BlogPost.vue` — opts into direct-image resizing.
- `src/pages/blog/BlogPortfolio.vue` — responsive lightbox.
- `src/services/blogCssContrast.js` (new) and `src/pages/blogSettings.vue`.
- Tests: `tests/unit/blog-css-contrast.spec.js` (new),
  `tests/unit/image-proxy.spec.js`, `tests/unit/render-image-proxy.spec.js`,
  `e2e/blog.spec.js`.

## Verification

- `bun run lint` — clean (ESLint, theme tokens, ARIA labels).
- `bun run test` — **3,078 tests across 327 files**, all passing.
- `bun run build` — succeeded.
- `bun run test:e2e:full` — **301 passed, 0 failed, 0 flaky**.
- Targeted blog suite — **37 passed**, including the new custom-CSS contrast
  warning and the portfolio viewer.
- Blog demo axe — post and portfolio clean at 1440×1100 and 390×844.
- `bun run perf:check` — passed; no budget refresh was needed.

## Authority and privacy impact

- No signing, payment, authority, crypto or moderation code changed.
- Direct body images still go through the reader's selected image proxy; direct
  mode and first-party assets are unchanged, and a failed resize falls back to
  the original URL.
- The contrast audit is entirely local to the settings editor; it adds no
  request, storage or analytics.

## Limits

- The contrast audit is not a full CSS cascade engine. It checks explicit
  text/background pairs and summarises variable/image/gradient pairs for manual
  review; inherited colours and more-specific overrides can still differ on the
  live blog.
- The main performance dashboard still measures apex routes only; a blog-host
  perf harness remains follow-up work.

## Deployment

- Committed as `3bba029` (`feat(blog): resize direct body images and warn on
  low-contrast CSS`) and pushed to `origin/master`.
- Live build: **`20261202T121548Z-3bba029df30e`**.
- Backup: `hurgenburgen:~/banksia-backups/banksia.io-20261202T121529Z.tar.gz`.
- Rollback:
  `./scripts/rollback.sh ~/banksia-backups/banksia.io-20261202T121529Z.tar.gz`.
- Live smoke: the `ausbitbank` blog settings page shows the new warning at
  1440 and 390 with five variable/image pairs flagged for manual review, one
  `h1`, no overflow, no console errors and axe clean. The `banksia-demo`
  portfolio lightbox requests the `1600x0` proxy copy, renders at 1200×858 and
  is axe clean.
