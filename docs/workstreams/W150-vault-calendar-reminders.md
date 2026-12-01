# W150 — Vault calendar reminders

Date: 2026-12-01
Status: implemented and verified locally

## Why

A recurring transfer is scheduled on chain, but readers have no local reminder
before a renewal or before access ends. `/subscriptions` showed the dates but
the reader had to remember them.

## Shipped

- `buildRenewalReminder` creates a standard RFC 5545 `VCALENDAR` event in the
  browser, with a one-day-before alarm.
- It uses the next payment when an open recurring transfer exists, otherwise the
  access-end date, and escapes commas/semicolons/newlines correctly.
- `/subscriptions` adds **Add reminder** next to each plan with a date. The
  download is named `banksia-renewal-<creator>.ics`; a notice confirms it.
- No email, server or tracking is involved.

## Verification

- `bunx vitest run tests/unit/vault-reminders.spec.js tests/unit/vault-membership-status.spec.js`
  — **17 tests** passing.
- `bunx playwright test e2e/vault.spec.js --config=playwright.config.js` —
  subscriptions test now asserts the action is present (**26/26** for the full
  vault suite).
- `bun run build` — succeeded.
- ESLint clean for the changed files.

## Remaining

- No email or push reminder; the `.ics` is the only channel.
- No per-plan reminder preference or lead time; the alarm is fixed at one day.
- The event is a point-in-time reminder, not a full recurrence series.
