# W155 — Members-only blog archive filter

Date: 2026-12-01
Status: implemented and verified locally

## Why

Premium posts were labelled on cards but the archive had no way to show only
members-only content. Readers and creators had to scan the whole list.

## Shipped

- The blog archive shows a **Members only** toggle when at least one post in the
  current archive carries `banksia_vault` metadata.
- The filter works in grid and magazine layouts, including the featured post.
- With the filter on and no premium posts, the empty state explains that public
  posts are hidden.
- The filter uses the existing lightweight `vaultSummary` parser; no crypto or
  extra chain reads are introduced.

## Verification

- `bunx playwright test e2e/vault.spec.js --config=playwright.config.js` — the
  blog-home membership test still passes (**30/30** full vault suite).
- `bun run build` — succeeded.
- ESLint clean for the changed file.

## Limits

- The toggle is local UI state; it is not encoded in the URL.
- It filters the posts already loaded by the blog store; **Load more** continues
  to fetch the next page as before.
- No member-only RSS feed or separate archive route.
