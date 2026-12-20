# W220 — Revision lens

Date: 2026-12-21
Status: implemented and verified locally

## Scope

Read-only revision history for posts and comments, using the HAFBE operations
index (`ausbitbank/operations/comments/{author}/{permlink}`) to reconstruct
edit snapshots from on-chain `comment_operation`s.

- Added `/@author/permlink/revisions` (timeline, verification state and
  expandable diffs) and `/@author/permlink/v/:version` (frozen revision view).
- Added `src/services/hive/revisions.js`: paginated HAFBE reads (up to five
  pages of 1,000 operations, with an honest truncation notice), `diff-match-patch`
  reconstruction, title/body/metadata diffs, edit-reason extraction, optional
  verification against the current chain post, typed error classification and
  a two-minute SWR cache entry.
- Frozen revision views are read-only: they hide votes, reblogs, comments,
  polls, edit actions and similar posts, skip normal post side effects, and
  emit `noindex, follow` without a canonical or Article JSON-LD.
- Post and comment editors link to revision history: an edited comment shows an
  "edited" marker linking to its timeline; the post page shows a revision link
  and an archived-revision banner on frozen views.
- Added comment-aware copy on both the timeline and frozen view.
- Added `tests/unit/revisions.spec.js` and revision-view metadata coverage in
  `tests/unit/apex-post-meta.spec.js`.

## Routes and components

- `src/router/routes.js` — `post-revisions` and `post-revision`.
- `src/pages/revisions.vue` — revision timeline and diff UI.
- `src/pages/post.vue` — frozen revision loading, rendering and metadata.
- `src/components/Comment.vue` — edited indicator and history link.
- `src/services/hive/revisions.js`, `src/services/chain/chainCache.js` — data
  layer and `revisions` TTL.
- `package.json` / `bun.lock` — `diff-match-patch` runtime dependency.

## Authority and privacy

No posting key, signing path, key storage, wallet action or storage scope
changed. The feature only reads public Hive data: the existing Hive RPC/bridge
post lookup plus the existing same-origin/cross-origin HAFBE API host already
used by other HAFBE readers. Revision pages are never indexed, and frozen views
do not accept votes, replies, edits or other write actions.

## Verification

- `bunx vitest run tests/unit/revisions.spec.js tests/unit/apex-post-meta.spec.js tests/unit/comments.spec.js`
  — 31 passed.
- `bunx eslint` on the touched source and spec files — clean.
- `bun run typecheck` — clean.
- `bun run build` — succeeded; manual browser checks on the built SPA covered:
  - real multi-edit post timeline and frozen v1 view at 1280px and 390px
    (`overflow: false`);
  - edit marker on a real edited comment and comment revision timeline;
  - frozen comment revision and comment-aware copy;
  - invalid revision and offline/network-failure states for both views;
  - `noindex, follow`, absent canonical and absent Article JSON-LD on frozen
    views, with the current post retaining its normal canonical metadata.

## Remaining work

- Phase 2: provenance panel (author signature, posting authority, timestamp and
  block, immutable/revocable summary) and a downloadable verification bundle.
- No E2E or axe run was added for this slice; browser checks were manual on the
  production build.
- HAFBE availability is external: if the index is unreachable, the UI reports an
  explicit error instead of an empty "no edits" state.
