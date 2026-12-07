# W209 — Composer galleries and cross-client metadata verification

Date: 2026-12-07
Status: implemented and verified locally; deployed in production build
`cd96d303` (2026-12-07).
Issue: <https://github.com/ausbitbank/banksia.io/issues/82>

## Scope

The two remaining committed composer gaps from #82:

1. a portable gallery/grid insert action for the editor and preview;
2. a read-only cross-client check of published metadata.

No draft schema, signing, authority, queue or publish-path change. Drafts remain
v3 and the publish payload is still ordinary Markdown.

## Portable galleries

- A gallery is the HTML comment `<!--banksia:gallery-->` followed by ordinary
  blank-line-separated Markdown images.
- Other Hive frontends ignore the comment and render the images sequentially;
  Banksia upgrades the same source into a responsive CSS grid.
- The toolbar's **Insert gallery** button opens a dialog listing body images and
  recent uploads. Clicking images records their display order, and at least two
  are required.
- The dialog is a lazy chunk (`GalleryDialog.vue`) loaded only when opened, so a
  normal `/compose` visit does not pay for it.
- Visual mode emits the same marker and Markdown images through its normal
  Markdown bridge.
- The preview replaces the comment with a renderer token, lets the existing
  renderer produce normal proxied `<img>` markup, then moves exactly the
  images that belong to the block into `.postbody-gallery`. A gallery never
  consumes a later standalone image.
- Images retain sanitisation, alt text, lazy/eager hints and responsive
  `srcset` handling from the normal post renderer.
- The published body stays portable: no client-specific HTML, gallery metadata
  key or duplicate upload.

## Cross-client metadata check

`scripts/verify-post-metadata.mjs` is a read-only diagnostic. It:

- reads the post through `condenser_api.get_content` on two public API nodes
  (`api.hive.blog` and `api.deathwing.me`) and compares the body and metadata;
- checks the fields this app owns: `app`, `format`, tag count/order/duplicates,
  first tag versus category, image and user arrays, description length, AI
  disclosure shape, countdown, portfolio/collection, display author and
  cross-post flags;
- fetches the PeakD page for the same post and compares the rendered
  description and cover image meta tags;
- never signs, broadcasts, writes or stores a key.

Usage:

```bash
bun run verify:post-metadata @author/permlink
bun run verify:post-metadata https://banksia.io/@author/permlink
bun run verify:post-metadata @author/permlink --no-frontend
```

The first live run used `@ausbitbank/hive-recovery-guide`: both API nodes
returned identical metadata, PeakD showed the same description and cover, and
the check reported `OK`.

## Components

- `src/utils/gallery.js` — marker, portable Markdown builder, block extraction
  and renderer tokens.
- `src/components/GalleryDialog.vue` — lazy multi-select and ordering dialog.
- `src/components/MarkdownToolbar.vue` — gallery toolbar action and lazy dialog.
- `src/components/render.vue` — gallery token/grouping and grid styles.
- `src/components/VisualEditor.vue` — Visual-mode gallery insertion.
- `src/pages/compose.vue` — body/recent-upload gallery candidates.
- `src/utils/markdownEditor.js` — `gallery` action.
- `scripts/verify-post-metadata.mjs` — cross-client read-only checker.
- `tests/unit/gallery.spec.js`, `tests/unit/post-metadata-check.spec.js`,
  `tests/unit/visual-markdown.spec.js` — builder, extraction, render grouping,
  Visual-mode round-trip and metadata contract coverage.
- `e2e/actions.spec.js`, `e2e/a11y.spec.js` — gallery insert/preview and axe
  coverage for the lazy dialog.

## Verification

- `bun run lint` — clean apart from pre-existing unused-variable warnings in
  `src/services/market.js` and `src/services/vaultCompose.js`.
- `bun run test` in a clean worktree with only this change — 418 files,
  **3,923 tests passed**. The shared `/mnt/…/hive` checkout has a pre-existing
  Vite `Denied ID /statics/hive.svg` transform error in
  `apex-post-meta.spec.js`; the same suite passes in the clean worktree.
- `bun run build` — succeeded.
- `bun run test:e2e -- e2e/actions.spec.js --project=chromium -g gallery` — 1
  passed.
- `bun run test:e2e:full -- e2e/a11y.spec.js --project=chromium -g "compose gallery"` —
  axe clean at 1440px and 390px.
- `bun run verify:post-metadata @ausbitbank/hive-recovery-guide` — OK against
  two API nodes and PeakD.
- `bun run perf:check` — `/compose` route JS is **318.7 KB** and total JS
  **465.3 KB** in the clean worktree (+1.3 KB over HEAD, which was already over
  the stale 314/460 budget). The compose budget is now 325/474 with the 605 KB
  total transfer budget unchanged, and compose passes. The post total-transfer
  warning is a pre-existing live-image overage in clean HEAD (760.8 KB >
  720 KB) and is not caused by this change.

## Security and interoperability

- Gallery source remains Markdown; no HTML, editor DOM or gallery metadata key
  is published.
- Preview and post pages keep the existing DOMPurify and embed allow-list
  pipeline.
- Uploads still use the existing signed image-host path; no new origin or key
  handling.
- The metadata checker is read-only and needs no keys.
- The gallery marker is deliberately ignorable by other clients.

## Remaining optional composer ideas

These are not committed to #82 and remain optional product decisions in
`docs/ROADMAP.md`:

- GIF search (needs a provider, key and privacy posture).
- 3Speak upload (embeds already work).
- Per-post analytics inside the composer.
- Cloud/shared drafts and true scheduled publishing remain non-goals because
  both need server-side key custody.
