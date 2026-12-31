# W228 — Automation and open web: Recipes, Action Links and Query Studio

Date: 2026-12-22
Status: implemented and deployed in production build `20261222T122425Z-8592a4ab91cc` (2026-12-22); CI verified

## Scope

- **Banksia Recipes:** declarative, strictly allowlisted local automation
  rules over price and manual triggers; conditions and actions limited to
  notify, history, draft, prefill and save. No script/eval, queue, signing or
  broadcast action exists. Price events fire on threshold crossings with
  persisted dedupe and re-cross cycle keys; simulation never persists events.
  Includes cooldown, cross-tab single-fire claims, local history/inbox,
  bfcache-safe lifecycle handling and a visibility-aware lazy runtime. Added
  `/recipes` and `src/boot/recipes.js`.
- **Action Links:** versioned fragment-only `HIVE-ACTION-1.<base64url>`
  unsigned action packets with strict allowlists, caps, expiry, account
  checks, summaries, queue conversion, canonical digest and bounded used
  dedupe. The builder refreshes creation time on edits and focus and refuses
  expired copies; review checks connectivity and queue metadata, rolls back
  partial additions and keeps failures retryable. Added `/actions/review` and
  `/developers/actions`; packets are only added to the queue after explicit
  review and confirmation.
- **Query Studio + Gateway:** visual and compact-syntax read-only query
  builder with shareable URLs, cache-first execution, ETag/304 handling,
  fixed HAFBE/RPC fallback, order-specific proposal bounds, stable row
  normalization without fabricated fields, cursor pagination and CSV/JSON
  export. Added `/developers/query` and the zero-dependency read-only
  `/api/v1` gateway with allowlisted entities, CORS, rate limiting, trusted
  proxy controls, caching and liveness-only health; runbook in
  `deploy/query-gateway/README.md`.

## Routes and components

- `src/services/automation/recipes.js`,
  `src/services/automation/recipeRuntime.js`, `src/pages/recipes.vue`,
  `tests/unit/recipes.spec.js`, `src/boot/recipes.js`.
- `src/services/actions/actionLinks.js`, `src/pages/actionReview.vue`,
  `src/pages/actionBuilder.vue`, `tests/unit/action-links.spec.js`.
- `src/services/query/queryStudio.js`, `src/pages/queryStudio.vue`,
  `deploy/query-gateway/server.mjs`, `deploy/query-gateway/README.md`,
  `tests/unit/query-studio.spec.js`.

## Authority and privacy

Recipes have no signing, transfer, queue or broadcast code path; they only
read local rules and write notifications, local drafts or inbox items. The
runtime is lazy-loaded off the initial shell and stops on pagehide.
Action Links carry unsigned public operation intent in a URL fragment; no
keys or encrypted memos are accepted, and nothing is signed or sent until the
user confirms queue insertion. Query Studio/Gateway is read-only with no
write RPCs, arbitrary proxy, private data or cookies; clients may fall back to
fixed public Hive endpoints when the gateway is unavailable.

## Verification

- Targeted unit tests: `recipes` (23), `action-links` (24) and
  `query-studio` (19) passed; scoped ESLint passed.
- `bun run lint`, `bun run typecheck`, `bun run test` (510 files / 5,124
  tests), `bun run build`, `bun run perf:check`, `bun run test:e2e:full`
  (409 passed, one retried flaky resilience spec) and
  `e2e/product-waves.spec.js` (19 passed, axe at 1440/390 including `/recipes`,
  `/actions/review`, `/developers/actions` and `/developers/query`) passed.
- `src/boot/recipes.js` lazily starts the runtime after idle; the feature smoke
  confirmed no page errors with external network unavailable.

## Remaining work

- Production deployment of the query gateway: `deploy/query-gateway` contains
  the server and a runbook, but no production nginx/Compose wiring or live
  gateway smoke is recorded here. Deployment wiring is being added separately.
- Additional recipe triggers remain intentionally unsupported until real data
  adapters exist.

## 2026-12-23 audit follow-up

- Removed unsupported recipe triggers from validation, matching, summaries and
  UI; kept only price and manual triggers and made simulation non-persisting.
- Added threshold-crossing persistence and re-cross keys, bfcache-safe runtime
  lifecycle, tag-field visibility by action and accurate action-link expiry
  and offline/failure handling.
- Query Studio now uses order-specific proposal start bounds, newest HAFBE
  comment fallback, derived witness ranks and no fabricated community posts or
  block signing keys; the gateway trusts proxy headers only by explicit
  configuration and reports health as liveness-only.
- Audit verification: lint, typecheck, full unit suite (515 files / 5,179
  tests), production build and affected E2E checks passed.
