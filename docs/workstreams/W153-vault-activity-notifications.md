# W153 — Vault activity and desktop alerts

Date: 2026-12-01
Status: implemented and verified locally

## Why

The dashboard only showed state. A creator who left the tab open had no local
history of what changed, and a payment that arrived while they were looking at
another app produced no browser alert. Readers also had no way to be told when
access arrived if they switched tabs.

## Shipped

- `src/services/vaultActivity.js` keeps a per-account local activity feed:
  new payments, access updates queued, refunds, revocations and restores. It is
  capped at 50 entries, deduplicated by id, and contains only public payment
  fields and account names.
- The dashboard shows an **Activity** card with unread count, the latest six
  events and **Mark all read**.
- New payments detected by the auto-issue refresh are recorded once per txid.
- `src/services/vaultAlerts.js` wraps the browser Notification API. The
  dashboard and subscribe page offer opt-in desktop alerts; a new payment or a
  newly granted membership shows a notification while a Banksia tab is open.
- Reader subscribe page: **Alert me when access arrives** requests permission
  and posts a notification when the grant appears.

## Limits

- Foreground only. Banksia has no push backend or service-worker push
  subscription, so a closed tab cannot notify.
- The activity feed is per browser/device; it is not synced across devices.
- Browser permission is controlled by the browser and can be revoked at any
  time.

## Verification

- `bunx vitest run tests/unit/vault-activity.spec.js` — activity feed tests.
- `bunx playwright test e2e/vault.spec.js --config=playwright.config.js` —
  **30/30** passing, including the after-load payment activity assertion.
- `bun run build` — succeeded.
- ESLint clean for the changed files.
