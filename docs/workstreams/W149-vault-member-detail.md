# W149 — Vault member detail and mobile subscriber cards

Date: 2026-12-01
Status: implemented and verified locally

## Why

The subscriber table was the only member view: no per-member payment history,
device list or grant detail, and on a phone it was an eight-column horizontal
scroll. Creators answering "when did this person pay?" or "why is this member
expired?" had to reconstruct it from the CSV.

## Shipped

- **Member details** opens from the subscriber row or card. It shows access,
  status, reader key, thumbprint, last/next payment, device count and the
  verified payments for that account/key with transaction links.
- Owners can re-issue from the detail panel; everyone gets a link to
  `/subscriptions?account=…`.
- Read-only viewers can open details but see no owner actions.
- Below 700px the subscriber table is replaced by member cards with the same
  account, grant, payment and action information. Premium-content and
  attention tables keep their existing horizontal scroll.
- Search and filters apply to both the table and the cards.

## Verification

- `bunx playwright test e2e/vault.spec.js --config=playwright.config.js` —
  **26/26** passing, including a member-details dialog test and a 390px card
  layout check.
- `bun run build` — succeeded.
- ESLint clean for the changed files.

## Remaining

- Per-member notes, refunds, revoke/comp and grant history are not in this pass.
- The detail panel reads the current in-memory payment window; a member older
  than the scan cap has no history there.
- Mobile cards do not paginate or virtualize yet.
