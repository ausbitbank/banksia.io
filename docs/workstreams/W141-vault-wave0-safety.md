# W141 — Vault Wave 0: reliable auto-issue and dashboard safety

Date: 2026-12-01
Status: implemented and verified locally

## Why

A mainstream membership has to keep working while the creator is looking at
the dashboard. The auto-issue card promised to check payments every 30 seconds
but only refreshed device metadata for rows that were already loaded. A payment
that arrived after the page loaded was invisible until a manual refresh, so the
timer could not queue access for the exact case it exists to handle.

The same pass closes several safety gaps found in the creator-dashboard audit:
read-only viewers could still see the passphrase form and row actions, logout
did not clear the in-memory vault, rotation/export accepted a mistyped
passphrase without confirmation, a truncated history scan could drop active
members from the next cumulative bulletin, and a failed plan load rendered as
"no members" instead of an unavailable state.

## Shipped

- `collectHistorySinceIndex` reads only history rows newer than the last seen
  index. Auto-issue merges those rows before checking `pendingCount`, and the
  dashboard shows "Last payment check" plus a **Check now** action.
- A running guard prevents the `pendingCount` watcher from re-entering
  auto-issue while a tick is still working.
- Read-only viewers no longer see the vault passphrase form, subscriber row
  actions, or the issue/cleanup controls.
- **Lock vault now** clears the in-memory session; logout and HiveAuth expiry
  clear it through a lazy import so the crypto chunk stays out of the shell.
- Rotation and export require a matching confirmation passphrase. Import asks
  before replacing the vault stored on the device.
- Issuing carries forward unexpired entries from the current bulletin when the
  history scan was truncated, so a cumulative bulletin cannot silently drop a
  paid member.
- Dashboard cleanup keeps a 15-minute grace window, longer than the reader's
  five-minute bulletin cache.
- The account-menu pending detector now scans the same 400-day window as the
  dashboard, so annual plans are not invisible.
- Revenue labels are honest for non-monthly plans: "Recurring revenue" with the
  live cadence, "Payments this period" instead of "New this period", and
  "Expired access" instead of "Failed / expired". The revenue note names the
  3,000-payment cap.
- A failed plan load shows an unavailable state in Overview, Subscribers and
  Revenue instead of zero members.
- Issuing clears the account-menu pending cache.
- The premium-content inventory scan window remains documented; the disabled
  Re-encrypt control is unchanged in this pass.

## Verification

- `bunx vitest run tests/unit/vault-*.spec.js tests/unit/account-history.spec.js`
  — **29 files / 462 tests** passing.
- `bunx playwright test e2e/vault.spec.js --config=playwright.config.js` —
  **20/20** passing, including new tests for a payment arriving after load, a
  read-only viewer, and locking the vault from the dashboard.
- `bun run build` — succeeded.
- ESLint clean for the changed files.

## Remaining

- Vault write status is still optimistic until the signing queue broadcasts
  (Wave 1).
- A missing shard can still surface as `tampered` once; the cleanup grace
  removes the common race. A forced re-resolve retry remains.
- Auto-issue still defaults on; a one-time consent/explanation is a dashboard
  UX item.
- Passphrase rotation does not verify the previous passphrase, only the new
  confirmation pair. The vault is already unlocked in memory when rotating.
