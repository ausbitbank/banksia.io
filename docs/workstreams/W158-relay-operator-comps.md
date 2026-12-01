# W158 — Operator-comped relay tenants

Date: 2026-12-01
Status: implemented and verified locally

## Why

A relay operator who owns the relay and a test blog should not have to keep a
live 5 HBD subscription on their own portal just to exercise the flow. Lowering
`PORTAL_MIN_AMOUNT` would comp every tenant, which is wrong for a public
provider.

## Shipped

- `PORTAL_COMP_BLOGS` is a comma-separated allowlist of blog accounts the
  operator hosts for free.
- The claim endpoint accepts a comped blog without scanning for a payment and
  issues the normal one-time upload token.
- The worker audit never suspends a comped tenant and marks its state
  `{ status: 'active', comped: true }`. A suspended comped tenant is restored
  from its stored bundle like a paid one.
- `parseCompBlogs` validates, normalises and de-duplicates the allowlist.
- `docker-compose.example.yml` and the portal README document the setting.

## Verification

- `bunx vitest run tests/unit/relay-portal.spec.js` — **20 tests** passing,
  including comp parsing and a suspended comped tenant being restored without a
  payment.
- ESLint clean for the changed files.

## Deployment

This is a portal/worker change, not the SPA. Set:

```env
PORTAL_COMP_BLOGS=ausbit.vsc
```

on both portal and worker, then restart both. The existing tenant state will be
restored on the next audit, or immediately by running the worker once.

## Scope

- Operator-only. It is not exposed in the Banksia UI and cannot be set by a
  creator.
- It bypasses relay billing only. Vault membership grants still come from the
  signed bulletin; the blog owner already gets an owner preview, and another
  account needs a grant or a self-payment.
