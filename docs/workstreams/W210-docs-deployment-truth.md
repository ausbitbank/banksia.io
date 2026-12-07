# W210 — Deployment status and CI hygiene truth pass

Date: 2026-12-07
Status: complete — documentation and operator decisions only; no runtime code
changed.

## Why

The roadmap and route atlas described a deployment state that no longer
existed. Production was running build `20261207T095513Z-cd96d3039cff` (commit
`cd96d303`, 2026-12-07), which already contained W196–W209: the creator claim
wizard, showcase and importer, composer visual mode and portable galleries, the
relay operator console, cross-chain swaps, shop reviews, the `@hiveio` warning
list and the Vault tier work. The documents still marked those surfaces as
"not deployed", and the roadmap claimed W205 was only in the working tree.

Several CI follow-ups were also already delivered: actions were pinned by SHA,
Node and Bun were pinned, the push job only covered `master` and tags, and
`bun run verify:deploy` existed as the post-deploy gate.

## Scope

- Record the real production build and the four `master` commits that are not
  deployed yet (the README/route-atlas split and three Vault reader-key fixes).
- Remove the stale `†` "not deployed" markers from `docs/ROUTES.md` and replace
  the legend with the current build identifier.
- Complete the route atlas redirect list (`/login`, `/signin`, `/signup`,
  `/register`, `/dashboard`, `/explore`, `/help`, `/faq`, `/u/:username`,
  `/user/:username`).
- Update the deployment status lines in W134, W135, W196, W197, W198, W199, W205
  and W209 to name the build that contains them.
- Close the already-delivered CI bullets, record the decision to keep the
  `ubuntu-24.04` runner pin, and describe the remaining deterministic-performance
  work as the only open CI item.
- Remove the Lightning `/@account/pos` metadata bullet: the route is live with
  the account-POS title, so the host reload has happened.
- Refresh the verification snapshot (unit tests were 3,948 in 421 files; they are
  now 3,962 in 422 files).
- Advance the next free workstream number to W211.

## Authority and privacy impact

None. No signing path, key handling, storage or network behaviour changed.

## Verification

- `bun run lint` — clean (three pre-existing unused-variable warnings in
  `src/services/market.js` and `src/services/vaultCompose.js`; no errors).
- `bun run test` — 3,962 tests in 422 files passed.
- `bunx playwright test --list --config=playwright.functional.config.js` — 288
  tests in 36 files.
- `bunx playwright test --list --config=playwright.config.js` — 389 tests in 45
  files.
- `bun run verify:deploy` — passed against the production edge (CSP, legacy
  host, route resolution, runtime asset MIME types, origin metadata and the
  inline-handler probe).
- Live checks: production `version.json` reports build
  `20261207T095513Z-cd96d3039cff`; `/claim`, `/showcase`, `/import`, `/swap`,
  `/seller`, `/review`, `/relays/operator` and `/@hiveio/pos` answer with the
  expected titles.
- `bun run build` — passed; the local build stamped
  `20261207T134802Z-7324abadcc74`, so the build pipeline is green with the
  documentation changes.

## Deployment

Deployed on 2026-12-07 from `master` at `2818b39c` with `./scripts/deploy.sh`.

- Build: `20261207T153027Z-2818b39cff5d`
- Backup: `hurgenburgen:~/banksia-backups/banksia.io-20261207T153003Z.tar.gz`
  (`sha256 e5e45d74a61b19ba759c17e75d216042b3e7c4a8792b51c8c77ec285c925ca18`)
- `bun run verify:deploy` passed against the edge after activation.
- `/version.json` and the service-worker cache name report the new build, and
  repeated edge reads returned the same 85-byte payload.

A real member-device smoke of the reader-key rotation still needs a signing
account; the code and mocked coverage are deployed.

## Remaining work

- Make the home snapshot, feed and route performance measurements deterministic
  enough for a PR gate by stubbing the live Hive/market hosts or recording a
  fixture. This is the only open CI item left in roadmap section 6.
- Live-smoke the Vault reader-key rotation on a real member device. The fixes
  are deployed in the build above.
- The Lightning item still needs a live keepsats deposit/conversion/payment smoke
  and a repeat of the HiveAuth hardware matrix for the signing paths.
