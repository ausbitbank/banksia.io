# W147 — Vault relay live health and diagnostics

Date: 2026-12-01
Status: implemented and verified locally

## Why

The dashboard's relay line was derived from local state and certificate parsing.
"On" meant "configured", not "healthy": a relay that was down, suspended, full
or publishing a stale report produced no signal, and the stored `lastError` was
never shown. A creator could close the dashboard believing grants would keep
flowing.

## Shipped

- `relayHealthSummary` turns the relay account's published status into a
  dashboard health line:
  - **No live status** when the relay has never published one;
  - **Relay reports a problem** when `ok` is false;
  - **Status is stale** when the last report is older than 24 hours;
  - **Healthy** with tenant/capacity and report age otherwise.
- The dashboard reads the relay account after the bulletin/certificate load, and
  refreshes it after a relay sync. Health is separate from the existing
  configured/needs-refresh/payment labels.
- The relay card shows the live health line, the report detail, and the stored
  last relay error.
- When members are pending and the relay is not healthy, a warning banner says
  automatic access may not be running.
- `relayHealthSummary` is tested as a pure helper, including missing, unhealthy,
  stale and healthy reports.

## Verification

- `bunx vitest run tests/unit/vault-relay-provider.spec.js tests/unit/vault-dashboard.spec.js`
  — **25 tests** passing.
- `bunx playwright test e2e/vault.spec.js --config=playwright.config.js` —
  **24/24** passing.
- `bun run build` — succeeded.
- ESLint clean for the changed files.

## Remaining

- Health is read from the relay account's on-chain status document, not from a
  direct portal `/health` probe. A portal probe is a later managed-hosting item.
- The 24-hour freshness window is fixed; a per-provider freshness preference
  would need a product field.
- No push/email alert yet; the warning is visible only when the dashboard is
  open or the account-menu badge is checked.
