# W200 — Vault waiting vs renewal counts

Date: 2026-12-05
Status: implemented and verified locally

## Why

The creator dashboard counted every `pending` member row as "waiting for
access". `enrichRows` marks a row `pending` when its grant is missing, expired,
**or** still valid but renews within the 24-hour pre-expiry window. A creator
with two members whose valid monthly grants were about to roll over therefore
saw "2 waiting" and "2 members are waiting for access" even though every member
could still decrypt posts.

`pendingWait` already filtered out valid grants for the oldest-wait label, so
the summary card and the count disagreed.

## Shipped

- New pure helper `memberAccessCounts(rows)` splits active, unblocked pending
  rows into `waiting` (missing or expired grant) and `expiring` (valid grant
  renewing inside the window), and returns `due` as their union.
- The dashboard now shows:
  - "N waiting" and "N renewing soon" relay chips;
  - "Waiting for access" and "Renewing soon" facts;
  - the pending banner and relay warning using the waiting count only;
  - the next-step card and stale-wait warning using the waiting count only.
- Auto-issue keeps using `due`, so valid grants are still refreshed before they
  expire. Blocked rows and rows whose subscription is no longer active are
  ignored by both counts.
- "Give access now" selects only active pending rows; `issueGrants` already
  limited automatic grants to active subscribers.

## Verification

- `bunx vitest run tests/unit/vault-dashboard.spec.js` — **23 passed**.
- Vault-focused unit suite (`vault-dashboard`, `vault-payments`,
  `vault-bulletin`, `vault-auto-issue`, `vault-pending`) — **98 passed**.
- `bunx eslint` on the changed files — clean.

## Remaining

- The account-menu badge (`vaultPending.js`) still counts valid grants that
  expire within 24 hours as "need a grant". That is deliberate renewal wording,
  not a locked-out claim.
- The 24-hour pre-expiry window remains fixed; a per-plan grace preference is
  still future work (see W94).
