# W157 — Relay provider detection and short-payment explanation

Date: 2026-12-01
Status: implemented and verified locally

## Problem

A managed Vault relay could be configured with a relay account, portal and
certificate but no provider product reference. The dashboard then looked only
at `relayState.provider`, found nothing, and showed the generic
"The relay has no current subscription payment for this blog" even when the blog
had paid the provider. A live example: `ausbit.vsc` paid `0.001 HBD` to
`ausbitbank` with memo `ausbitbank/relay-service`, while the provider plan is
`5.000 HBD` per month, so the payment was found but was still short.

## Shipped

- The dashboard scans the blog's own transfer history for provider-product
  memos, fetches the candidate provider posts and matches
  `banksia_vault_relay.relay_account` to the configured relay account.
- A detected provider reference and recurrence are written into the local relay
  state, so the payment can be evaluated even when an older dashboard never
  stored the provider.
- `relayPaymentSummary` accepts the provider's expected amount and returns
  `amountShort` plus the expected label.
- `relayServiceStatus` now explains the real reason:
  - a short payment names the paid amount and the provider plan;
  - an overdue payment says its period ended;
  - a missing payment says no transfer from this blog was found and suggests the
    relay operator if another account pays.
  - a sufficient, current payment no longer produces "Payment needed" from a
    stale local claim.
- The relay card's billing line shows "Last relay payment … · provider plan …"
  when the amounts differ.

## Verification

- `bunx vitest run tests/unit/vault-relay-sync.spec.js` — **21 tests** passing,
  including short, sufficient, overdue and missing payment states.
- `bunx playwright test e2e/vault.spec.js --config=playwright.config.js` —
  **30/30** passing.
- `bun run build` — succeeded.
- ESLint clean for the changed files.

## Live finding for `ausbit.vsc`

The chain contains a one-time `0.001 HBD` transfer to `ausbitbank` with product
`ausbitbank/relay-service` on 2026-11-29. The provider listing is
`5.000 HBD` every 730 hours. The relay portal is therefore correct to ask for a
current subscription; the dashboard now says the payment is short instead of
missing.

## Limits

- Provider detection only inspects payments made by the blog account itself. If
  an operator pays for the tenant from another account, the dashboard cannot
  attribute it automatically.
- The portal remains the billing authority; the on-chain summary is a helper.
