# W145 — Vault payment truth: queue status and retry

Date: 2026-12-01
Status: implemented and verified locally

## Why

The subscribe page queued the active-key payment and immediately said "Payment
added to your signing queue", even when the wallet rejected it, the extension
was missing, or the account was offline. It also kept polling for a grant that
could never arrive. A reader had no idea whether the payment was waiting,
sent, or failed.

## Shipped

- `pay()` keeps the queue item returned by `addToQueue` and the page reads its
  `queueMeta` status: pending, broadcasting, sent or failed.
- The status card now says:
  - "Payment added to your signing queue" while approval is pending;
  - "Sending payment…" while broadcasting;
  - "Payment sent — waiting for access" after the chain accepts it;
  - "Payment was not sent" with the wallet error and a **Retry payment** action
    when the queue item fails.
- A failed item stops the access poll. The reader can retry, which removes the
  failed queue entry and queues the same payment again, or review the signing
  queue directly.
- "Check again" only appears once the payment is sent (or the page already has
  a grant).
- The subscribe e2e test now mocks a successful active-key Keychain broadcast,
  so it verifies the sent path instead of silently relying on a failed queue.

## Verification

- `bunx playwright test e2e/vault.spec.js --config=playwright.config.js` —
  **24/24** passing, including new failed-queue and sent-path coverage.
- `bun run build` — succeeded.
- ESLint clean for the changed files.

## Remaining

- RC (resource credits) preflight is still not checked; the wallet error is
  surfaced after the attempt.
- Retry re-queues a fresh operation with a new subscription id. A payment that
  actually reached the chain but failed local reconciliation could be retried;
  the reader should check the transaction/queue before doing so.
- Receipts and renewal reminders on `/subscriptions` remain a later item.
