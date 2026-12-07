# W135 — Blog sharing, link ergonomics and shop empty states

Date: 2026-11-30
Status: implemented and verified locally; deployed in production build
`cd96d303` (2026-12-07).

## Why

The second pass focused on the places where a creator or reader still has to
know the implementation, not just the product:

- Pinned, portfolio and featured-product fields only accepted bare permlinks,
  but creators copy full post URLs.
- Branding fields only accepted image URLs; there was no upload path for a
  logo, hero or favicon.
- An account whose name is reserved by Banksia was offered a subdomain that
  cannot resolve to a blog.
- Shop and portfolio empty states showed Hive Open Market metadata to readers.
- Blog posts had no share action, and blog 404s had no route back to search.
- The creator dashboard and subscriptions page still used protocol words
  (“bulletin”, “P-256 reader key”, “grant”) in reader-facing copy.
- A settings payload over the on-chain byte budget only failed after the
  creator pressed Save.
- The “Continue shopping” cart action went to `/blogs`, not a shop.

## What changed

### Creator inputs

- Pinned posts, portfolio items, featured products and contributor fields now
  accept pasted post/profile links as well as bare references. A new
  `parsePostReference()` accepts Banksia, Peakd, Ecency, community URLs, `/p/`
  fallbacks and `@author/permlink`. Unit tests cover the accepted and rejected
  shapes.
- Logo, hero and favicon fields now include inline image upload buttons using
  the existing signing uploader.
- The account lookup accepts an `@` prefix and allows 17 characters while the
  prefix is typed.
- Reserved blog labels (`about`, `settings`, `shop`, …) are rejected on
  `/blogs` with an explanation, and blog settings shows a banner explaining
  that the account keeps its apex page instead of a subdomain.
- The settings save bar blocks the save when the projected metadata is over
  the 12 KB budget, names the likely cause, and stays visible on mobile in
  that state.

### Reader and owner surfaces

- Blog posts have a Share action: native share when the browser supports it,
  otherwise a copy-link fallback with an inline status.
- Blog post and blog 404 states link back to Banksia search.
- Blog shop and portfolio empty/disabled states speak to readers first, with
  owner shortcuts only when the owner is signed in.
- The blog Contact page has a Membership help section linking to
  `/subscriptions` and the membership explainer on the apex.
- Cart’s “Continue shopping” is now “Browse blogs” to match where it goes.
- Replaced reader-facing “bulletin”, “P-256 reader key” and “grant” copy with
  “access update”, “private key” and “access”.
- Renamed the creator dashboard section from “Bulletins” to “Access updates”.
- Hid the floating back-to-top button on phones while the blog save bar owns
  the bottom edge, so it no longer covers form fields.

### Launch docs

- Updated the Vault launch checklist: deploy the SPA and the origin metadata
  service, not the retired Worker, and re-run the live smoke before the
  announcement.

## Authorities and data

- No signing, payment, envelope, bulletin or authority logic changed.
- The new image buttons reuse the existing posting-key image upload flow.
- No new network reads; link parsing is local.

## Verification (local)

- `bun run lint` — clean, theme-token check clean.
- `bun run test` — 278 files, **2,638 tests passed** in the shared worktree.
- `bun run build` — succeeded.
- `bun run test:e2e -- e2e/blog.spec.js` — **28 passed**, including the new
  pasted-link, `@`-lookup, reserved-name and share checks.
- `bun run test:e2e:full -- e2e/vault.spec.js` — **17 passed**.
- `bun run test:e2e:full -- e2e/a11y.spec.js` — 26 passed with 5 flaky retries
  on live-data routes; no failures.
- 60-route browser crawl — no Vue “property not defined” warnings, no
  horizontal overflow at 390px, and every route had an `h1`.
- Manual 390px check of the branding upload controls and the fixed save bar.

## Shared-worktree note

Another concurrent session had uncommitted changes in `subscribe.vue`,
`VaultPaywall.vue`, the user-search/login components and several Vault service
files while this workstream was verified. Those files were **not** touched or
staged by W135. The unit count above includes their tests because the worktree
is shared.

## Deploy gate

Not deployed. Run the full Chromium gate, deploy the SPA, and smoke `/blogs`,
`/settings/blog`, a blog post Share action, the shop empty state and one
two-account membership before announcing.
