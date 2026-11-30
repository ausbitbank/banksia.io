# W136 — Blog post not-found metadata

Date: 2026-11-30
Status: implemented and verified locally

## Scope

`src/pages/blog/BlogPost.vue` only called `setPageMeta` after a post loaded. A
missing or disallowed post (including a route with no permlink) left the previous
post's title, canonical, Open Graph card and `Article` JSON-LD in the document,
and the not-found view had no `noindex`. Client-side navigation between a post
and a dead link could therefore expose the wrong canonical and structured data.

## Behaviour

- Every not-found path now sets page metadata before rendering the state:
  - no permlink in the route;
  - the blog store returns `null` (deleted, unclaimed, contributor/community
    post not allowed by the blog settings, or a failed content read).
- The not-found page uses `Post not found — <blog title>`, a plain description,
  `og:type: website`, the current path as `og:url`, and `noindex: true`.
- `setPageMeta` already removes the canonical and clears JSON-LD for `noindex`
  pages, so the previous post's canonical and `Article` block are removed.
- A successfully loaded post still calls `updateMeta()` exactly as before.

## Components

| Area | Files |
| --- | --- |
| Blog post page | `src/pages/blog/BlogPost.vue` |
| Unit coverage | `tests/unit/blog-post-meta.spec.js` |
| E2E coverage | `e2e/blog.spec.js` |

## Authority and privacy

- Metadata only; no signing, wallet, network read or storage change.
- The not-found description contains only the public blog/account name.
- `noindex, follow` prevents dead or disallowed posts from being indexed while
  keeping the blog's internal links crawlable.

## Verification

- `bun run lint` — clean.
- `bun run test` — full suite green (see `docs/ROADMAP.md`).
- New unit coverage — 3/3: stale canonical/JSON-LD replacement, missing
  permlink, success path still uses article metadata.
- Targeted Chromium: the new E2E passes and axe is clean on the not-found state
  at 1440×900 and 390×844.
- `bun run build` — succeeded.
- `bun run perf:check` — passed in this worktree.

## Remaining

- Pre-rendered social crawlers still depend on the origin metadata service; this
  slice fixes the client-side SPA metadata after navigation, which is what a
  stale card affected.
