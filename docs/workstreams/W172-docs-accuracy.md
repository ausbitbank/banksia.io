# W172 — Documentation accuracy pass

Date: 2026-12-02
Status: implemented, verified locally and merged after W169

## Goal

Bring the public and operator documentation back in line with the current
`origin/master` build after W162–W166. This pass only changes prose, tables and
links: no application, signing, payment, authority, crypto, moderation, nginx or
deployment behaviour changed. `docs/ROADMAP.md` and
`docs/workstreams/README.md` are coordinator-owned and were not edited.

## Audit method

- Read `AGENTS.md`, `README.md`, `docs/ROADMAP.md`,
  `docs/workstreams/README.md`, `docs/SECURITY.md`, the integration notes, the
  operator smoke checklists and the deploy READMEs.
- Compared every route in the README feature tour with `src/router/routes.js`
  and `src/router/blogRoutes.js`.
- Compared documented test counts with `bun run test` and Playwright `--list`.
- Compared Vault shard limits with `src/services/vaultBulletin.js` and the
  existing `docs/SECURITY.md` threat notes.
- Re-checked every relative Markdown link and the `bun run`/`scripts/*` commands
  in the changed files.
- Checked the CORS claims against the dated re-verification recorded in
  [`docs/integrations/v4vapp-lightning.md`](../integrations/v4vapp-lightning.md).

## Findings and fixes

| Area | Finding | Fix |
| --- | --- | --- |
| README test counts | The testing section still said “about 3,000 unit tests and more than 240 functional E2E checks”. The current tree has 3,065 unit tests in 326 test files, 210 fast functional Chromium checks and 300 checks in the full Chromium gate (299 passed plus one unrelated `/health` a11y flake that passed on rerun). | Replaced the estimate with the verified counts. |
| README route list | The feature tour had no row for `/recovery`, `/relays` (and `/settings/relay-provider`), `/accounts` or `/@:username/upvotes`, all of which shipped in W127–W161. | Added the missing rows and described the existing behaviour without widening any authority claim. |
| README search scope | “A unified search across nine categories, from accounts to Lightning invoices” counted the Lightning invoice/address jump as a result category. `SEARCH_TYPES` has eight indexed categories; Lightning is a separate jump. | Changed both mentions to eight chain categories plus Lightning invoice/address jumps. |
| Vault shard limits | `vault-protocol.md` and `vault-device-authorization.md` still described 8–1,024 shards, a ~50 KB manifest and a ~250,000-member ceiling, and omitted the `shardAlg: 2` 32-bit plot. The issuer caps at 512 shards (~140,000 members), matching `src/services/vaultBulletin.js` and `docs/SECURITY.md`. | Corrected the protocol prose, limits table, JSON schema, reader derivation rules and the device-authorization notes; documented `shardAlg: 2` and the 32-bit index above 256 shards. |
| v4v.app CORS research | `docs/account-creation-research.md` still said `banksia.io` was missing from the v4v.app allowlist. The bridge allowlist was re-verified on 2026-12-01 with both production origins present. | Updated the summary, provider table, Option E and decision matrix with a dated note; kept the caveat that the account-creation endpoints need their own check. |
| v4v.app proposed routes | The Lightning study still listed `/tools/pos` and `/tax` as surfaces. The shipped POS route is `/@:account/pos`; tax classification lives in the wallet CSV export. | Updated the fit map and POS UX note to the implemented route. |
| W165/W166 status | Both records said “deployment pending” while their own Deployment sections list live builds, backups and rollback commands. | Changed the status line to “implemented, verified locally and deployed”. |
| W27b internal link | The record linked to `deploy/nginx/hive.ausbit.dev.conf`, which was renamed after the W81 rebrand. | Pointed the link at `deploy/nginx/banksia.io.conf` and noted the rename. |
| Recovery smoke checklist | The unit-test list named `tests/unit/offline-owner-signer.spec.js` twice. | Removed the duplicate entry. |
| SECURITY HSTS note | The preload caveat only mentioned `ausbit.dev`, although the canonical origin is now `banksia.io` and the shared vhost covers both. | Named both domains in the caveat. |

## Files changed

- `README.md`
- `docs/SECURITY.md`
- `docs/account-creation-research.md`
- `docs/integrations/v4vapp-lightning.md`
- `docs/integrations/vault-device-authorization.md`
- `docs/integrations/vault-protocol.md`
- `docs/recovery-testnet-smoke.md`
- `docs/workstreams/W27b-issue-triage.md`
- `docs/workstreams/W165-blog-image-lcp.md`
- `docs/workstreams/W166-guest-onboarding.md`
- `docs/workstreams/W172-docs-accuracy.md` (this record)

## Verification

- `bun run test` — **326 files / 3,065 tests passed** on the merged tree.
- `bunx playwright test --config=playwright.config.js --list` — **300 tests in
  35 files**.
- `bunx playwright test --config=playwright.functional.config.js --list` —
  **210 tests in 26 files**.
- Relative Markdown link check across the repository — no broken links. The only
  remaining hits are literal `<url>` / `...` placeholders inside `docs/DEVLOG.md`
  templates, not links.
- Every `bun run <script>` and `scripts/*` path in the changed files was checked
  against `package.json` and the working tree; none were removed or renamed.
- Route references were checked against `src/router/routes.js` and
  `src/router/blogRoutes.js`, including the five newly documented routes.
- Shard limits were checked against `BULLETIN_SHARD_MAX`,
  `BULLETIN_SHARD_COUNTS`, `BULLETIN_SHARD_ALG_WIDE` and `shardIndexForRkt`.
- `git diff --check` — clean.
- No code changed, so `bun run lint`, a production build, an E2E run and axe were
  not required for this pass.

## Coordinator follow-up

The coordinator applied the two file-level items this pass deliberately left
alone:

- `docs/workstreams/README.md` now indexes W141–W161, W167–W169 and W172, records
  the W152/W160 collisions, and sets the next free number to **W173**.
- `docs/ROADMAP.md` records W167–W169 and W172, and the CI note now says the
  Playwright pin is already `1.65.1` while `.github/workflows/ci.yml` still has
  the older 1.58.x comment for the `ubuntu-24.04` decision.

## Deployment

Documentation-only; no separate build or deploy. Merged after the W169 live
build (`20261202T111148Z-7cf956010b57`).
