# W130 — Vault relay discovery and operator handoff

Date: 2026-11-29
Status: implemented locally; hosted control plane is a separate follow-up

## Problem

The open-source relay already exists at
<https://github.com/ausbitbank/banksia-vault-relay>, but the main Banksia repo
only named `banksia-vault-relay` without a URL. The creator dashboard could
create a certificate and export a bundle, but it did not tell a creator or a
future agent where the relay lives, how to run it, or how a managed service
would fit.

This workstream makes the repository discoverable and turns the bundle export
into a copyable operator handoff.

## Changes

- Added canonical relay links in `src/config/relay.js`.
- Added `src/services/vaultRelaySetup.js`:
  - generates the exact `git clone` / `npm ci` / `npm run build` / `init` /
    `doctor` / `run --dry-run` / `run` sequence;
  - supports multi-blog operators through the relay's `add` command;
  - provides a Markdown handoff for support threads.
- Creator dashboard relay card now:
  - links to the relay repository, operations guide and integration spec;
  - shows the real exported bundle filename;
  - renders the operator command block with a copy button;
  - says that a managed relay can use the same certificate and bundle flow.
- Added a managed-provider marketplace:
  - `src/services/vaultRelayProvider.js` parses HOM subscription products with a
    `banksia_vault_relay` extension and builds provider listings.
  - `/relays` puts self-hosting first and lists active managed providers.
  - `/relays/:author/:permlink` explains the plan, provider trust signals and
    queues the existing recurring HBD payment.
  - Post-payment handoff links to the Vault dashboard with the relay account
    prefilled, then to the provider's upload/support channel.
  - `/settings/relay-provider` lets any Hive account publish a provider listing
    through the normal posting queue.
- Added `docs/promotion/relay-provider-listing.md` with the schema and an
  ausbitbank listing template.
- Added `deploy/relay-portal/`: a tokenised upload portal and worker for a
  managed relay. The portal accepts a bundle with a one-time token; the worker
  writes the tenant config/secrets and triggers a relay restart. It never gives
  the portal the relay posting WIF.
- Added `docs/integrations/vault-relay-hosting.md`:
  - current relay capabilities and gaps;
  - recommended paid plan shape;
  - target control-plane/data-plane architecture;
  - tenant lifecycle and proposed API;
  - phased automation (manual → upload portal → Banksia integration → multi-tenant);
  - security, billing/metering, operator runbook and risks.
- Added the repository URL to:
  - `AGENTS.md`
  - `README.md`
  - `docs/integrations/vault-relay.md`
  - `docs/prompts/W90-vault-relay-prompt.md`
  - `docs/promotion/creator-runbook.md`
  - `docs/promotion/vault-launch.md`

## Components

| Area | Files |
| --- | --- |
| Relay links | `src/config/relay.js` |
| Operator handoff | `src/services/vaultRelaySetup.js`, `src/pages/blogVault.vue` |
| Provider marketplace | `src/services/vaultRelayProvider.js`, `src/pages/relays.vue`, `src/pages/relayProvider.vue`, `src/pages/relayProviderSettings.vue`, `src/router/routes.js`, `src/components/CommandPalette.vue` |
| Provider listing guide | `docs/promotion/relay-provider-listing.md` |
| Managed upload portal | `deploy/relay-portal/` |
| Integration docs | `docs/integrations/vault-relay.md`, `docs/integrations/vault-relay-hosting.md` |
| Discovery | `AGENTS.md`, `README.md`, `docs/prompts/W90-vault-relay-prompt.md`, `docs/promotion/creator-runbook.md`, `docs/promotion/vault-launch.md` |
| Tests | `tests/unit/vault-relay-setup.spec.js`, `tests/unit/vault-relay-provider.spec.js`, `tests/unit/relay-portal.spec.js`, `e2e/relays.spec.js` |

## Verification

- `bunx vitest run tests/unit/vault-relay-setup.spec.js` — 4 passed.
- Targeted Vault relay/dashboard tests — pass.
- `bun run lint` — clean.
- `bun run build` — succeeded.
- `e2e/vault.spec.js` — full Vault suite passes with the new dashboard card.
- `e2e/relays.spec.js` — 4 passed: directory, empty untagged directory,
  provider purchase queue and operator listing queue, with axe on the public
  pages. The directory pages Hivemind at 20 posts per request and treats a
  missing tag as an empty directory.
- `bun run test` — **269 files / 2,533 tests** passing.
- `bun run test:e2e:full` — **226 passed** in the clean release-gate worktree.
- `bun run perf:check` — passed.
- Deployed on 2026-11-29 at `20261129T041123Z-b6a5d9f53bd8`; live `/relays`
  shows the self-host path and the empty-provider state when no listing exists,
  and `/settings/relay-provider` loads with no page errors.

## Remaining work

The paid hosted service is intentionally not built here. The next steps are in
[`docs/integrations/vault-relay-hosting.md`](../integrations/vault-relay-hosting.md):

1. Phase 0 — manual hosted onboarding with the existing CLI and this dashboard
   handoff.
2. Phase 1 — authenticated upload portal and tenant registry.
3. Phase 2 — **Send to managed relay** and monthly bundle reminders in the
   dashboard.
4. Phase 3 — per-tenant isolation, billing, alerting and a status page.

The relay's own admin surface remains GET-only and loopback-first; a hosted
service needs a separate write control plane. Do not expose the relay admin
token or bundle passphrase to the browser.

## References

- Relay: <https://github.com/ausbitbank/banksia-vault-relay>
- Operations: <https://github.com/ausbitbank/banksia-vault-relay/blob/main/docs/OPERATIONS.md>
- Hosted design: [`docs/integrations/vault-relay-hosting.md`](../integrations/vault-relay-hosting.md)
- Companion integration: [`docs/integrations/vault-relay.md`](../integrations/vault-relay.md)
