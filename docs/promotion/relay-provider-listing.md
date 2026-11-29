# Publishing a managed Vault relay listing

A managed relay is a normal **Hive Open Market subscription product** with a
`banksia_vault_relay` extension. Creators find active listings at
`/relays`, pay the provider, then click **Connect** on the listing. The Vault
dashboard creates the certificate and sends the encrypted bundle; the portal
finds the payment, registers the tenant and reports it on the public status
document.

The listing is not the relay itself. Running the relay is separate:
<https://github.com/ausbitbank/banksia-vault-relay>. The reference managed
portal and worker are in
[`deploy/relay-portal/`](../../deploy/relay-portal/).

## Publish from the app

1. Sign in with the account that will receive the subscription.
2. Open `/settings/relay-provider`.
3. Fill in:
   - listing title
   - price in HBD
   - billing period (month/week/year)
   - relay Hive account (must be different from the seller)
   - onboarding mode: operator handoff or upload portal
   - optional service/support/docs URLs and region
   - features (one per line)
4. Queue the listing and approve the posting-key comment in the signing queue.
5. The listing appears at `/relays/<seller>/<permlink>` once indexed.

The default permlink is `relay-service`. Re-publishing the same permlink updates
the same listing.

## Suggested ausbitbank listing

Use these as a starting point, then adjust to the real host and support address:

```json
{
  "title": "Ausbitbank managed Vault relay",
  "price": "5.000 HBD",
  "recurrence": 730,
  "relayAccount": "ausbit-relay",
  "region": "Global",
  "onboarding": "upload",
  "endpoint": "https://relay.ausbit.dev",
  "uploadUrl": "https://relay.ausbit.dev",
  "support": "https://banksia.io/@ausbitbank",
  "docs": "https://github.com/ausbitbank/banksia-vault-relay/blob/main/docs/OPERATIONS.md",
  "maxBlogs": 25,
  "features": [
    "Delegated grants while your dashboard is offline",
    "Sharded bulletins and reader-device keys",
    "Certificate revocation and relay-key rotation",
    "Daily backups and health monitoring"
  ]
}
```

Do not publish a listing until the relay host, relay account, monitoring and
support channel are actually ready.

## Listing metadata

The product post uses the standard HOM fields:

```json
{
  "content_type": "product",
  "version": 0.1,
  "currency": "HIVE:HBD",
  "price": 5,
  "subscription": 1,
  "subscription_recurrence": 730,
  "status": 1,
  "tags": ["vault-relay", "relay", "service"],
  "banksia_vault_relay": {
    "v": 1,
    "plan": "relay",
    "relay_account": "relay-account",
    "endpoint": "https://relay.example",
    "upload_url": "https://relay.example/upload",
    "support": "https://relay.example/support",
    "docs": "https://relay.example/docs",
    "region": "EU",
    "features": ["Sharded bulletins", "Device keys"],
    "onboarding": "upload",
    "max_blogs": 1,
    "status": 1
  }
}
```

Rules:

- `relay_account` must be a valid Hive account and must not equal the seller.
- `endpoint`, `upload_url`, `support` and `docs` must be HTTPS.
- `onboarding` is `manual` or `upload`; `upload` requires `upload_url`.
- `status` 1 is active; 2/3 are treated as unavailable by the directory.
- Price, recurrence and seller come from the HOM product post, never from a URL.
- The relay account's current posting key is read from chain when the creator
  authorises it. Never ask a creator for a private key.

## What the provider must operate

- A dedicated Hive relay account with its own posting key.
- The open-source relay service and its SQLite state.
- The certificate and bundle ingestion flow (manual in Phase 0, upload portal
  later).
- Health checks for certificate expiry, bundle period, relay RC and outbox.
- A support channel and a refund/incident policy.
- Backups and a plan for revoking a tenant immediately.

See [`docs/integrations/vault-relay-hosting.md`](../integrations/vault-relay-hosting.md)
for the hosted control-plane design, tenant lifecycle and phased automation.

## What the creator sees

1. `/relays` with self-hosting first, managed providers below.
2. Provider detail page with price, relay account, features, trust signals and
   the self-host alternative.
3. A direct recurring HBD payment using the existing signing queue.
4. A post-payment handoff:
   - authorise the provider's relay account
   - export the encrypted bundle
   - use the provider's upload portal or support channel
5. `/orders` for the subscription and `/settings/blog/vault` for revocation.
   The provider page shows the provider's self-reported status: relay health,
   tenant count and capacity.
6. The creator opens `https://relay.ausbit.dev`, enters the Hive account that
   paid, and the portal finds the matching provider payment and creates a
   one-time upload link automatically. The operator can still issue a manual
   token if the payment is older than the portal's history window.

## Self-host first

The directory deliberately puts the open-source relay ahead of managed
providers. Self-hosting keeps the encrypted bundle on infrastructure the creator
controls and avoids content-key custody with a third party. Managed hosting is
for creators who cannot keep a relay online, not a requirement.
