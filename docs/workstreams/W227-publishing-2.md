# W227 — Publishing 2.0: Wire, Margin Notes and Embeds

Date: 2026-12-22
Status: implemented and deployed in production build `20261222T122425Z-8592a4ab91cc` (2026-12-22); CI verified. Follow-up fixes applied 2026-12-23 for embed RPC wire shape, dotted Hive account validation, market builder/docs alignment, margin-note persistence failure handling, published share-link route resolution, and clearing active state on bare `/margin-notes`.

## Scope

- **Banksia Wire:** visible and machine-readable `banksia.syndication`
  metadata with source author/permlink/url, license, content SHA-256, source
  update detection/diff, provenance banner, source URL parser, posting-key
  republish operation builder, local prepared/queued ledger and a read-only
  public wire feed. Added `/wire`.
- **Margin Notes:** quote/context/offset/hash anchors with exact, normalized
  and fuzzy fallback, `banksia_anchor` reply metadata, posting-key reply
  operation builder, shareable signed local fragments, published note share
  links, bounded local notes and explicit reviewed reply queueing. Added
  `/margin-notes` and `/@:author/:permlink/notes`.
- **Banksia Embeds:** zero-dependency Node ESM service rendering read-only
  post/account/block/market cards and oEmbed JSON with strict CSP, escaping,
  HTTPS-only images, ETags, caching, HEAD and honest upstream errors; plus a
  local `/developers/embed` builder. Runbook in `deploy/embeds/README.md`.

The original draft's Publishing Assistant was removed by the compose Clips
fold; compose Clips now cover that workflow.

## Routes and components

- `src/services/publishing/wire.js`, `src/pages/wire.vue`,
  `tests/unit/banksia-wire.spec.js`.
- `src/services/publishing/marginNotes.js`, `src/pages/marginNotes.vue`,
  `tests/unit/margin-notes.spec.js`, `tests/unit/margin-notes-page.spec.js`.
- `deploy/embeds/server.mjs`, `deploy/embeds/README.md`,
  `src/pages/embedBuilder.vue`, `tests/unit/banksia-embeds.spec.js`.

## Authority and privacy

Wire builds a posting-key comment operation but never queues or broadcasts
without explicit user confirmation. Margin Notes stores local notes only and
prepares replies for explicit review; local-note share links are self-contained
fragments and reject tampering/caps; published note share links resolve against
the public discussion on route entry. Embeds are server-side read-only: no
scripts, cookies, analytics, localStorage, signer or private content; only
public chain reads and allowlisted HTTPS images.

## Verification

- Targeted unit tests for `banksia-wire`, `margin-notes`, margin-notes page
  behavior and `banksia-embeds` pass; scoped ESLint passes.
- Full lint, typecheck, unit, build, performance and end-to-end verification were
  recorded with the production deployment above.

## Remaining work

- ~~Add live reverse-proxy oEmbed/CSP smoke coverage; the embed service is
  unit-tested with injected RPC responses.~~ Done 2026-12-31: deployed the
  embed sidecar (`scripts/deploy-embeds.sh`, `bun run embeds:deploy`) behind
  nginx `/embed/` + `/oembed` proxy locations, added `/health`, and added the
  live `embedsCheck` CSP/oEmbed gate to `scripts/verify-deploy.mjs`.
- Optional published-post wire badges on the main post page; the feed already
  reads metadata from public posts.
