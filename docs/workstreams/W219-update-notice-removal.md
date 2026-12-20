# W219 — Update notice removal

Date: 2026-12-20
Status: implemented, verified and deployed

## Scope

Removed the proactive app update prompt and banner. The PWA still registers its
service worker and retains stale-chunk recovery, but updates are no longer
surfaced as a waiting-worker notice with reload/apply controls.

- Deleted `src/components/ui/UpdateBanner.vue`,
  `src/services/updateNotice.js`, `src/services/swUpdates.js` and their two
  unit specs.
- Removed the banner mount from `src/App.vue` and the waiting-worker prompt
  state from `src/boot/pwa.js`.
- Made stale-chunk recovery promptless in `src/boot/chunkRecovery.js` and
  simplified the build-stamp rendering in `src/components/ui/BuildStamp.vue`
  and `src/pages/about.vue`.
- Simplified the service-worker install/activate messaging in `public/sw.js`
  and `scripts/stamp-build.mjs`.
- Updated `e2e/pwa.spec.js` and `docs/DEPLOYMENT.md` for the silent-update
  behaviour and removed the obsolete prompt assertions.

## Authority and privacy

No signing path, key handling, storage scope or network origin changed. The
service worker and stale-chunk recovery continue to use the existing same-origin
assets only.

## Verification

- `bunx vitest run tests/unit/stale-bundle.spec.js` — 6 passed.
- `bun run lint` — clean (ESLint, theme tokens, ARIA labels, security sinks and
  documentation guard).
- `bun run build` — succeeded.
- `e2e/pwa.spec.js` — 3 passed.
- PR #372 passed all CI checks; master CI run `50631071430` passed unit, build,
  mocked E2E (306 passed) and the full release gate, including accessibility
  and performance budgets.
- Deployed via `./scripts/deploy.sh`; edge deploy verification passed. Live
  `https://banksia.io/version.json` serves build
  `20261220T134608Z-3326b98694ac`. Backup:
  `hurgenburgen:~/banksia-backups/banksia.io-20261220T134542Z.tar.gz`.

## Remaining work

None for update-prompt removal. Offline shell and installability remain covered
by `e2e/pwa.spec.js` and the PWA measurement check.
