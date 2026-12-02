# W165 — Blog image delivery and reading LCP

Date: 2026-12-02
Status: implemented, verified locally, deployment pending

## Goal

Make blog reading and blog discovery lighter on mobile data. Blog hosts render
plain `<img>` elements rather than the post-body renderer, so covers, logos,
avatars and card thumbnails bypassed the image proxy the rest of the app uses.
A camera export or a 2048px logo could therefore be downloaded at full size for
a 38–92px slot. This work moves those surfaces onto the reader's selected proxy
at display size, starts the lead image early, and keeps the original URL as a
one-time fallback.

No signing, payment, authority, crypto, moderation or data-fetching behaviour
changed.

## Audit method

- Read the live blog hosts (`ausbitbank.banksia.io`) with a Playwright LCP
  observer at 1440×1000 and 390×844.
- Ran the same measurement against `scripts/blog-demo.mjs` assets in a clean
  `origin/master` worktree and in the W165 worktree.
- Compared real `Content-Length`/`size_download` values for the original and
  proxy-resized URLs of the same images.
- Re-ran the blog demo's responsive sweep (1920→320px) and axe checks at
  1440px and 390px.

## Findings and fixes

| Area | Finding | Fix |
| --- | --- | --- |
| Blog hero cover | The LCP element on `ausbitbank.banksia.io` was a 1918×240 `files.peakd.com` image painted as a 1440×860 cover, fetched at full size with no priority hint. | Covers now go through `BlogImage` at 640/960/1280w with `fetchpriority="high"`, `loading="eager"` and `sizes="100vw"`. The decorative hero is capped at 1280px so it does not download a 1600px source for a 28%-opacity background. |
| Blog logo | A 2048×2048 PNG was rendered in a 38×38 slot (4.07 MB on the live blog). | The header logo requests a 96px proxy copy, keeps `width`/`height`, and falls back to the original if the proxy rejects the host. |
| Blog avatar | The hero avatar was a 2048px source displayed at 92px. | Requests a 192px copy. |
| Blog cards | Card thumbnails were full-size sources rendered at 320–430px and lazy-loaded. | 320/480/640/800w responsive sources for grid cards and 480/800/1200/1600w for full-width feature/list cards, with `sizes` matching the real column. |
| Blog post cover | The cover was a raw full-size image with no priority hint when the body had no image. | Proxy-resized 480/800/1200/1600w, eager and high priority as the likely LCP. |
| Blog post body | Blog posts did not opt into the renderer's lead-image priority path, so the first body image stayed `loading="lazy"`. | New `prioritize` render prop marks the first body image eager/high without waiting for measurements. |
| Preload wait | The existing `preload` path waited for dimensions of up to four body images before inserting the article, so a slow below-fold image could pin the LCP. | It now measures only the lead image; below-fold images keep native lazy loading. |
| Shop/portfolio | Product gallery and portfolio/shop cards also used raw full-size images. | Same proxy-resized sources; the product main image is prioritised. |

## Byte savings (measured on the original and resized URLs)

| Image | Original | Resized | Saving |
| --- | ---: | ---: | ---: |
| Demo blog hero (1280w / 640w) | 535,729 B | 208,572 B / 63,404 B | 61% / 88% |
| Demo blog card (480w) | 461,076 B | 35,393 B | 92% |
| Demo blog logo (96w) | 54,535 B | 4,371 B | 92% |
| Live `ausbitbank` logo (96w) | 4,071,077 B | 17,160 B | 99.6% |
| Live blog card (480w mobile) | 1,386,515 B | 269,275 B | 81% |
| Live blog card (800w wide layout) | 1,386,515 B | 722,584 B | 48% |
| Live blog hero (1280w) | 498,074 B | 299,319 B | 40% |

## LCP measurements

Real remote images, 3-run median, blog demo with the live default proxy:

| Surface | Before | After |
| --- | ---: | ---: |
| Blog home 1440px | 1,872 ms | 652 ms |
| Blog home 390px | 1,676 ms | 472 ms |
| Blog post 1440px | 1,172 ms | 1,668 ms |
| Blog post 390px | 1,144 ms | 1,744 ms |

The post figures moved with the remote Wikimedia CDN rather than the code. A
controlled run that served every remote image from the same local fixture after
a fixed 250 ms delay (5-run medians) produced:

| Surface | Before | After |
| --- | ---: | ---: |
| Blog home 1440px | 508 ms | 504 ms |
| Blog home 390px | 468 ms | 476 ms |
| Blog post 1440px | 568 ms | 572 ms |
| Blog post 390px | 592 ms | 588 ms |

So the post change adds no structural delay; the home gain is real and comes
from smaller proxied images. The post's Wikimedia body image is still not
resizable because the renderer does not proxy that host.

## Components

- `src/components/blog/BlogImage.vue` (new) — proxy-resized image with
  responsive widths, priority, fallback and attribute passthrough.
- `src/services/blogImages.js` (new) — URL/srcset helpers and width sets.
- `src/components/render.vue` — `prioritize` prop; lead-only preload probing.
- `src/pages/blog/BlogPost.vue`, `BlogHome.vue`, `BlogPortfolio.vue`,
  `BlogProduct.vue`, `BlogShop.vue`
- `src/components/blog/BlogPostCard.vue`
- `src/layouts/BlogLayout.vue`
- Tests: `tests/unit/blog-images.spec.js` (new),
  `tests/unit/render-image-proxy.spec.js`

## Authority and privacy impact

- No key handling, signature, queue, payment, membership or moderation code was
  touched.
- Images continue to use the reader's selected proxy (`hive`, `ecency` or
  `direct`); `direct` mode and first-party `files.banksia.io` assets stay
  unproxied.
- A proxy failure falls back once to the original URL, so a host that the proxy
  cannot fetch does not produce a broken blog.
- No new storage, logging or server-side custody was added.

## Verification

- `bun run lint` — clean (ESLint, theme tokens, ARIA label check).
- `bun run test` — **3,036 tests across 323 files**, all passing.
- `bun run build` — succeeded.
- `bun run test:e2e:full` — **293 passed, 0 failed, 0 flaky**.
- Blog demo axe — blog home and blog post clean at 1440×1100 and 390×844.
- Blog demo responsive sweep — no horizontal overflow at any width from 1920px
  down to 320px.
- `bun run perf:check` — passed; no budget changes were needed.
- A clean `origin/master` worktree built the same routes for the before/after
  measurement; the controlled LCP run shows no regression.

## Deployment

- Main work: `4a9013d` (`perf(blog): resize blog images and prioritise the
  reading LCP`), then `b7f115d` (feature/list card sizing and the unsafe-src
  guard) and `8178ddf` (wide-card `sizes` for owner layouts); all pushed to
  `origin/master`.
- Deployed build: **`20261202T092212Z-8178ddf14beb`** at
  <https://banksia.io> and on the blog hosts.
- Deploy backups:
  `hurgenburgen:~/banksia-backups/banksia.io-20261202T084538Z.tar.gz`,
  `banksia.io-20261202T091006Z.tar.gz` and
  `banksia.io-20261202T092154Z.tar.gz`.
- Rollback:
  `./scripts/rollback.sh ~/banksia-backups/banksia.io-20261202T092154Z.tar.gz`.
- Live smoke on `ausbitbank.banksia.io`:
  - `/version.json` matches the pushed commit.
  - Blog home and post return 200 with one `h1`, no horizontal overflow and no
    console/page errors.
  - Home hero uses `1280x0` at 1440px and `640x0` at 390px, eager with
    `fetchpriority="high"`; the logo is `96x0`; card images use the responsive
    proxy variants (800px selected for the wide live card, 480px on mobile).
  - The post lead body image is `loading="eager" fetchpriority="high"` with its
    existing `srcset`/`sizes`.
  - Blog home is axe-clean at 1440px and 390px. The post reports one
    owner-CSS contrast violation on the owner-styled “Read on Banksia” button
    (see Remaining); the app's default theme is clean.

## Remaining

- Portfolio and post lightboxes still open the full-size original on demand;
  that is the detailed-view trade-off and was left unchanged.
- Inline post images from non-Hive hosts (for example Wikimedia) are still not
  proxy-resized; Hive-hosted body images keep the renderer's existing
  `srcset`/`sizes`.
- The live `ausbitbank.banksia.io` blog's owner-authored custom CSS sets the
  post “Read on Banksia” button to white on its red bar token, which axe reports
  as a contrast violation on that host. The app's default themes and the blog
  demo are axe-clean; this is owner CSS, not an application token, and is left
  under the owner's control.
- A full axe matrix for every blog theme/variant remains separate work (W85).
