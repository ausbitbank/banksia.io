# W142 — Vault reader trust: no paywall flash, no duplicate payment

Date: 2026-12-01
Status: implemented and verified locally

## Why

A paid member could open a premium post and see another “Join for …” button
before their stored reader key and grant had been checked. Clicking it could
queue a second subscription. The subscribe page also created a reader key on
page view even for logged-out visitors, and it told anyone holding a key
“Payment received — unlocking…” without knowing that a payment had happened.

This pass closes those three trust gaps. No protocol or crypto change.

## Shipped

- Premium posts start signed-in readers in a neutral `checking` state while the
  reader key, product and grant resolve. The paywall shows
  “Checking your membership…” with no price or join action until the state is
  known. It falls back to `locked` when there is no key or the key belongs to
  another account.
- The apex post page gets the same checking state and, for parity with the blog
  host, now passes owner/permlink context and renders the owner-preview card
  instead of a paywall.
- `/subscribe` makes the membership check before showing the payment form:
  - an existing grant shows “You’re already a member” with the access end date
    and a manage link;
  - an open recurring transfer for the same product shows “You already have a
    recurring payment” and no pay button;
  - an existing local key with no grant shows a warning to check subscriptions
    rather than pay again.
- `/subscribe` no longer mints a reader key on page view. The key is created on
  demand when the reader presses Pay, after the sign-in and plan checks.
- `payment-pending` / `no-entry` copy now says no active membership was found
  on this device and that a just-made payment can take a minute, instead of
  claiming a payment was received.

## Verification

- `bunx vitest run tests/unit/vault-subscribe.spec.js tests/unit/vault-render.spec.js
  tests/unit/vault-payments.spec.js tests/unit/vault-unlock.spec.js` — **82
  tests** passing.
- `bunx playwright test e2e/vault.spec.js --config=playwright.config.js` —
  **22/22** passing, including new tests for an existing member and an existing
  recurring transfer.
- `bun run build` — succeeded.
- ESLint clean for the changed files.

## Remaining

- A recurrence whose bulletin read fails still falls back to the pay form with
  an “already has a key” warning rather than a hard block.
- Payment queue failure and HBD/RC preflight are the next payment-truth items.
- Renewal/expiry reminders and receipts are not in this pass.
