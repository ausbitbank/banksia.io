# W167 — Search quality

Date: 2026-12-02
Status: implemented, verified and deployed

## Scope

A focused quality pass over the existing unified search. The work stays inside
the current client-side search pipeline and its public read helpers:

- relevance ordering for exact matches before partial matches;
- honest result counts and a useful empty state that never invents a count;
- clear entity labels for account, post, tag and community results (and the
  remaining chain/governance groups);
- preserving the W164 behaviours: pasted-link jumps and zero-count tag
  suggestions.

No backend contract, data source, signing, payment, authority, crypto or
moderation behaviour changed. No new storage key was introduced.

## Findings and changes

| Area | Finding | Fix |
| --- | --- | --- |
| Tag facets | Suggestions were sorted by frequency only, so a partial tag (`artist`, 3 posts) could outrank the exact tag the visitor typed (`art`, 1 post). | Real tags are ordered exact match → prefix → frequency; a synthetic zero-count “explore” hint always comes after real tags. |
| Witnesses | Search filtered partial matches and then sorted only by vote weight, so a witness whose name merely contained the query could outrank the exact witness account. | Exact owner, then prefix, then substring, then a URL match; votes remain the tie-breaker. `@name` input is accepted. |
| Proposals | Results were filtered by any field but sorted only by votes, so a subject mentioning a number could outrank the proposal with that exact id. | Exact proposal id ranks first, then subject/creator matches, then vote weight. |
| Posts | An exact title match and a title that merely mentions the query scored nearly the same, letting a popular partial match win. | Exact title and title prefix receive a bounded boost; exact permlink is also recognised. Engagement still breaks ties. |
| Communities | Name and title matching used one substring bucket. | Name/title now distinguish exact, prefix and substring matches before subscriber count is used. |
| Counts | The status line said “N results”, but N is the number of rows each group returned within its display cap (accounts 11, posts 50, tags 12, …), not a chain-wide total. | The status now reads “Showing N result(s) for …”, which is true for the rows on screen. Synthetic tag suggestions remain excluded from the total and every tab count. |
| Empty state | A query with no direct matches still shows a zero-count tag suggestion, but the status only said “No results”. | When a synthetic tag suggestion exists, the status names the suggested `#tag` feed below. When there is no suggestion, the existing shorter/different-query hint remains. |
| Entity labels | Group headings were clear, but the eyebrow above each heading used generic words (`Profile`, `Content`, `Topic`, `Space`, `Chain`, `DHF`, `Governance`). | Each eyebrow now names the entity: `Account`, `Post`, `Tag`, `Community`, `Block`, `Transaction`, `Proposal`, `Witness`. |

The existing relevance path already handled exact account names first
(`rankAccounts`) and held unrelated popular posts out of a relevance search
(`postMatchesQuery`); both are unchanged apart from regression coverage.

## Components

- `src/services/unifiedSearch.js` — post, tag, community, witness and proposal
  ranking; no network calls.
- `src/pages/search.vue` — “Showing” status, suggested-tag empty-state copy,
  entity eyebrows, `tagSuggestion` computed from the existing synthetic facet.
- `tests/unit/unified-search.spec.js` — ranking and facet ordering coverage.
- `e2e/search.spec.js` — exact-account/entity-label check, deterministic
  zero-result suggestion check, saved-search removal round-trip.

## Authority and privacy impact

None. Search is a read-only public surface:

- no signing, broadcast, authority or payment code is touched;
- no new network origin, dependency or storage key is added;
- saved searches remain local to the browser, and the ranking helpers operate
  only on data already returned by the existing read layer;
- no result count, facet or suggestion is fabricated. Zero-count suggestions
  are explicitly marked synthetic and excluded from totals.

## Verification

- `bun run lint` — clean (ESLint, theme tokens, ARIA labels).
- `bun run test` — **3,043 tests across 324 files**, all passing.
- `bun run build` — succeeded; local build id
  `20261202T102959Z-8324fe6ad178` (the home snapshot market read timed out and
  was skipped; the build itself and the stamped assets completed).
- `E2E_PORT=4211 bun run test:e2e -- e2e/search.spec.js` — **8/8 passed**,
  covering pasted-link jumps, grouped results, moderation reveal, exact-account
  ordering and entity labels, the mocked zero-result tag suggestion, shared URL
  filters, saved-search persistence/removal and the command-palette handoff.
- axe WCAG A/AA on `/search` at 1440px and 390px — clean (existing a11y spec,
  single test run against this build).
- The E2E empty-state test routes only the public Hive search reads to empty
  responses; it does not change application code or mock private helpers.

## Deployment

- Coordinator gate on the combined tree: `bun run lint` clean,
  **3,043 unit tests across 324 files**, build succeeded, `bun run
  test:e2e:full` **297 passed**, `bun run perf:check` passed.
- Live build: **`20261202T104240Z-65f37ee4fd92`**.
- Backup: `hurgenburgen:~/banksia-backups/banksia.io-20261202T104220Z.tar.gz`.
- Rollback:
  `./scripts/rollback.sh ~/banksia-backups/banksia.io-20261202T104220Z.tar.gz`.
- Live smoke: `/search?q=ausbitbank` shows “Showing 57 results”, the Accounts
  group is labelled **Account**, `@ausbitbank` is first, and axe is clean at
  1440 and 390 with one `h1` and no console errors.

## Remaining work

- Counts are displayed-result counts, not chain-wide totals. A true count would
  need a search index/backend contract and is deliberately out of scope here.
- Relevance is still computed client-side over the bridge feeds that
  `fetchPostSearch` already gathers (trending/created/hot for keywords, the tag
  feed for tags). A dedicated search backend is a separate project.
- Saved-search polish beyond the existing local add/remove/export/import was
  reviewed but not expanded in this pass; removal is now covered end to end.
- Deployment, live smoke and the full Chromium release gate are coordinator
  owned. This record only claims the local checks above.
