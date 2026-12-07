# W199 — Relay operator console

Date: 2026-12-05
Status: implemented and verified locally; deployed in production build
`cd96d303` (2026-12-07).

## Why

A managed Vault relay operator could publish a listing and let the relay report
health on chain, but had no single place to answer the day-to-day questions:
is the relay healthy, how much capacity is left, which blogs are served, which
bundles are stale or missing a certificate, and what HBD actually arrived. The
creator dashboard and public directory answer the creator's questions; they do
not answer the operator's.

## Shipped

- New read-only page at `/relays/operator`:
  - resolves the operator context from the signed-in account, a `?relay=`
    account, or a `?provider=<author>/<permlink>` listing reference;
  - reads the relay account's public `posting_json_metadata` status
    (`banksia.io.vault_relay`) for health, uptime, version, capacity, HP/RC and
    the per-tenant `relays` list;
  - scans the provider account's Hive history for HBD transfers whose memo names
    the listing product and shows the newest payment per tenant, a payment
    ledger and a 30-day total;
  - joins tenants with certificate, bundle period, queued grants, last block and
    payment state, and sorts anything needing review first;
  - exports the matched payments as CSV;
  - links from the relay directory, relay provider settings and the settings
    index.
- The vhost has an exact `/relays/operator` location and the route is in the
  prerender list, so the SPA shell is served with a noindex head instead of
  falling through the unknown-route 404. The pre-deploy host check now requires
  that location.
- `src/services/relayOperator.js` holds the pure parsing and summarising logic:
  payment memo matching, per-blog latest payment, paid-through/overdue/short
  states, period freshness, attention sorting and warnings.
- No signing, queue, transaction, key, bundle or portal write is added. The page
  is `noindex`; the portal and worker remain the billing authority.

## Data sources and limits

- **Status:** the relay account's own published snapshot. It is only as fresh as
  the relay's last status publish; the page warns after 24 hours.
- **Payments:** the provider's `get_account_history`, filtered to transfer
  operations and bounded to 400 days / five pages. Any tenant without a match in
  that ledger is then read from its own transfer history, so a busy provider
  account does not hide a small tenant payment. Only transfers whose memo is JSON
  naming the listing product are matched, matching the portal's rule. Comped
  tenants, payments from another account, plain-text memos and payments older
  than the scan window are not attributed and are shown as unmatched.
- **Tenants:** only blogs listed by the relay status. A relay that has not
  published a status shows an empty state instead of guessing.
- The console never contacts a provider URL and never reads the portal's
  authenticated tenant records. Reporting the portal's grace/suspension state
  remains a future control-plane integration.

## Components

- `src/pages/relayOperator.vue` — operator console.
- `src/services/relayOperator.js` — parsing, payment summary and snapshot.
- `src/router/routes.js` — `/relays/operator`.
- `src/pages/relays.vue`, `src/pages/relayProviderSettings.vue`,
  `src/pages/settingsIndex.vue` — entry points.
- `deploy/nginx/banksia.io.conf`, `scripts/lib/prerender-meta.mjs`,
  `scripts/check-nginx-host.sh` — route shell, noindex prerender and host check.
- `tests/unit/relay-operator.spec.js` — payment parsing, summary, tenant states,
  stale status, certificate/bundle/queued-grant warnings and period helpers.
- `e2e/relays.spec.js` — operator console render, KPIs, tenant table, payment
  ledger, CSV action and axe at 1440/390.

## Authority and privacy

- Read-only public-chain data only. No posting/active operation is queued.
- The relay account's status and tenant blog names are already public on chain.
- Payment memos and amounts are public Hive transfers. The page exposes no
  passphrase, bundle, keyring, certificate signature secret or portal token.
- The CSV export happens locally in the browser.

## Verification

- `bunx vitest run tests/unit/relay-operator.spec.js` — 9 tests passing.
- `bunx vitest run tests/unit/account-history.spec.js tests/unit/relay-operator.spec.js`
  — 20 tests passing.
- `bun run test:fast` — 391 files passing, 4 skipped; 3,599 tests passing,
  49 skipped.
- `bunx eslint` on every changed file — clean.
- `bun run build` — succeeded; `/relays/operator` emitted as its own route chunk.
- `bun run test:e2e -- e2e/relays.spec.js` — 5 tests passing, including the new
  operator console test and axe at 1440px/390px.
- Live read-only check against `@ausbit-relay` and `ausbitbank/relay-service`:
  one tenant (`ausbit.vsc`), certificate present, bundle period `2026-11`, and
  one matched `0.001 HBD` payment correctly flagged short against the
  `5.000 HBD` listing.
- Deployed on 2026-12-05 at `20261205T075257Z-402a8338f43a`. The deploy
  verification passed, including the route check, and live
  `https://banksia.io/relays/operator` returns **200** with a prerendered
  `robots noindex, follow` head. The vhost backup is
  `/etc/nginx/sites-available/banksia.io.bak-20261205-075205`; the SPA backup is
  `hurgenburgen:~/banksia-backups/banksia.io-20261205T075233Z.tar.gz`.

## Follow-ups

- Read the portal/control-plane tenant state (grace, suspension, comped flag,
  last bulletin) through an authenticated operator endpoint.
- Show a revenue trend and a previous-window comparison once the portal exposes
  authoritative billing periods.
- Add an operator alert/status-page handoff; the on-chain status remains the
  public source.
- Consider a multi-relay operator view for suites with several relay accounts.
