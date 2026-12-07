# W211 — Documentation drift guard and consistency pass

Date: 2026-12-08
Status: complete — documentation, one lint cleanup and a CI guard; no user-facing
behaviour changed.

## Why

W210 corrected the deployment status by hand, but nothing stopped the same drift
from returning. A sweep found more of it: `README.md` still quoted 3,948 tests in
421 files and called the creator path "in `master`"; `W36-short-form-feed.md` was
absent from the workstream index; the numbering-collision list omitted six
prefixes; and the route atlas missed three redirect aliases. The roadmap's open
list also mixed delivered notes into the Vault and blog sections, and three
unused-variable lint warnings obscured the signal from `bun run lint`.

## Scope

- Refresh the README test counts (3,962 tests in 422 files) and drop the stale
  "in `master`" creator note.
- Add `W36-short-form-feed` to the workstream index and record its deployment.
- Complete the W-number collision list (W5, W25, W27, W36 short-form, W67, W205).
- Add `/settings/recovery`, `/welcome` and `/start-blog` to the route atlas.
- Remove delivered Vault/blog notes from the roadmap's open-work list so it only
  lists real gaps.
- Clear the three unused-variable lint warnings in `market.js` and
  `vaultCompose.js`; `paperGridStep` no longer takes the unused `mid` argument.
- Add `scripts/check-docs.mjs`, its unit spec and a `docs:check` script. `lint`
  now fails when a workstream record is missing from the index, a documented
  `bun run` command does not exist, a relative Markdown link is broken, or the
  route atlas regains a "not deployed" dagger.
- Close the stale planning issue #87; the phased plan shipped under W54–W58 and
  the two remaining operator checks stay in roadmap section 4.

## Components

`README.md`, `docs/ROADMAP.md`, `docs/ROUTES.md`,
`docs/workstreams/README.md`, `docs/workstreams/W36-short-form-feed.md`,
`scripts/check-docs.mjs`, `tests/unit/check-docs.spec.js`,
`src/services/market.js`, `src/services/vaultCompose.js`,
`src/components/market/MarketGridBuilder.vue`, `package.json`.

## Authority and privacy impact

None. No signing path, key handling, storage or network behaviour changed. The
`paperGridStep` signature change only drops an unused argument.

## Verification

- `bun run docs:check` — clean.
- `bun run lint` — clean, zero warnings (the three pre-existing warnings are
  removed).
- `bunx vitest run tests/unit/check-docs.spec.js` — 3 tests passed.
- `bunx vitest run tests/unit/market.spec.js tests/unit/vault-publish.spec.js
  tests/unit/vault-integration.spec.js tests/unit/vault-vectors.spec.js
  tests/unit/vault-render.spec.js` — 167 tests passed.
- `bun run test` — 3,965 tests in 423 files passed.
- `bun run build` — passed; stamped `20261207T152657Z-2818b39cff5d`.

## Remaining work

- Make the home snapshot, feed and route performance measurements deterministic
  enough for a PR gate (the only open CI item).
- Live-smoke the Vault reader-key rotation on a real member device. The fixes
  are deployed in build `20261207T153027Z-2818b39cff5d`.
- Decide whether unclaimed blog previews stay public or become claim-only after
  the first abuse report (roadmap section 8).
