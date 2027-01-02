# Banksia Vault relay portal

A small tokenised upload portal for a managed Banksia Vault relay. It is
intentionally separate from the relay's GET-only admin surface:

- The **portal** accepts an encrypted bundle from a creator with a one-time
  token.
- The **worker** turns the accepted bundle into a relay tenant, writes the
  per-tenant secret and config, and asks the host to restart the relay.
- The relay itself remains the only process with the relay posting key.

The relay account on chain is **`ausbit-relay`**. There is no
`ausbitbank-relay` account; use `ausbit-relay` everywhere.

The reference deployment uses:

- Provider account: `ausbitbank`
- Relay account: `ausbit-relay`
- First smoke tenant: `ausbit.vsc` / `ausbit.vsc/membership`
- Portal origin: `https://relay.ausbit.dev`
- Relay admin: `127.0.0.1:8789`
- Portal: `127.0.0.1:8792`
- Provider listing product: `ausbitbank/relay-service`
- Minimum claim amount: `5.000 HBD` (the ausbit-relay price)

## Server layout

```text
/home/<operator>/relay/
  docker-compose.yml          # deploy/relay-portal/docker-compose.example.yml
  relay/                      # git clone of banksia-vault-relay
  portal/                     # deploy/relay-portal from the Banksia repo
  data/                       # runtime state, owned by 10001:10001
  relay.config.json           # created by relay init
  first-bundle.json           # temporary first tenant bundle
```

The portal is public at **https://relay.ausbit.dev**; the relay admin stays on
`127.0.0.1:8789`.

## 1. Prepare the directories

```bash
mkdir -p ~/relay
cd ~/relay
git clone https://github.com/ausbitbank/banksia-vault-relay.git relay
# Copy this portal directory from the Banksia repo:
#   ~/relay/portal/
mkdir -p data
chown -R 10001:10001 data
```

Copy `docker-compose.example.yml` to `~/relay/docker-compose.yml` and
`nginx.conf.example` to `/etc/nginx/sites-enabled/relay.ausbit.dev` when you get
to step 6.

Build the images:

```bash
cd ~/relay
docker compose build
```

## 2. Bootstrap the relay (no creator needed)

A managed relay starts empty. Tenants are added by the upload worker after each
creator sends a bundle, so there is no first-bundle handoff and no per-creator
operator work.

Run the bootstrap script. It asks for the relay posting WIF once, writes the
config and secrets, fixes ownership, starts the stack and prints both health
checks:

```bash
cd ~/relay
./portal/bootstrap.sh
```

Never paste the WIF into chat or a ticket. The underlying command, if you prefer
to run it by hand:

```bash
cd ~/relay
docker run --rm -it --user 0 \
  -e RELAY_POSTING_WIF \
  -v "$PWD:/app/t" \
  --entrypoint node \
  banksia-vault-relay:local dist/cli.js bootstrap \
  --config /app/t/relay.config.json \
  --relay-account ausbit-relay \
  --portal-url https://relay.ausbit.dev \
  --admin-host 0.0.0.0 \
  --admin-port 8789

docker run --rm --user 0 -v "$PWD:/app/t" --entrypoint chown \
  banksia-vault-relay:local -R 10001:10001 /app/t/data /app/t/relay.config.json
```

This writes:

- `relay.config.json` (v2, `relays: []`, `portal` set)
- `data/secrets.env` containing the relay WIF and admin token. For v2
  public-key uploads, also add `RELAY_BUNDLE_PRIVATE_KEY` to this file (a
  base64url 32-byte P-256 private scalar, or `RELAY_BUNDLE_PRIVATE_KEY` in the
  worker environment) and keep it readable only by UID 10001.

The portal URL is required. `run` refuses to start without it and `doctor`
reports `relay-portal` as a failed check. Set `PORTAL_URL` to use a different
origin with `bootstrap.sh`.

`bootstrap` enables `bulletin.allowStaleBundle`, so a creator-approved bundle
keeps working across UTC month boundaries. Certificate lifetime defaults to 365
days. Use `--require-current-bundle` if you want strict per-month rotation.

## 3. Verify

```bash
docker run --rm --user 0 -v "$PWD:/app/t" --entrypoint node \
  banksia-vault-relay:local dist/cli.js doctor --config /app/t/relay.config.json
```

`doctor` passes with zero tenants. The first tenant appears after a creator
uploads a bundle.

## 4. Start the stack

```bash
cd ~/relay
docker compose up -d
docker compose ps
curl -fsS http://127.0.0.1:8789/health
```

With no tenants `/health` reports `relays: []` and `ok: true`. After the first
creator uploads a bundle the worker writes the tenant and restarts the relay.
Check logs:

```bash
docker compose logs -f relay
```

## 5. Portal smoke test

```bash
curl -fsS http://127.0.0.1:8792/api/health
```

The portal should return:

```json
{ "ok": true, "service": "banksia-relay-portal", "relayAccount": "ausbit-relay" }
```

## 6. Nginx and TLS

`relay.ausbit.dev` needs a Cloudflare DNS record (proxied A to the ingress IP
from `CUSTOM_DOMAIN_INGRESS_IPV4`, or a CNAME to `ausbit.dev`). The existing
`*.ausbit.dev` certificate (`ausbit.dev-0001`) covers it.

The example vhost's `/api/claim` limiter is keyed on `$binary_remote_addr`
(restored to the customer by the single-IP HAProxy PROXY protocol). The main
`banksia.io` vhost already includes `/etc/nginx/cloudflare-realip.conf` at
`http` scope, so a relay vhost on that host inherits it and `$remote_addr` is
the end customer. On a standalone relay host, run
`node scripts/refresh-cloudflare-ips.mjs` and uncomment the include at the top
of the vhost; without it the limiter is per Cloudflare edge rather than per
customer (still unspoofable).

```bash
sudo cp ~/relay/portal/nginx.conf.example /etc/nginx/sites-enabled/relay.ausbit.dev
sudo nginx -t
sudo systemctl reload nginx
curl -fsS https://relay.ausbit.dev/api/health
```

If Cloudflare has a redirect or page rule for `*.ausbit.dev`, exclude
`relay.ausbit.dev`.

**Single-IP HAProxy host:** the example binds public `443`, which is the
standalone relay-host profile. If `relay.ausbit.dev` is served by the same
machine as the main Banksia origin, HAProxy already owns public 443 and routes
this known host to nginx. In that case change the listener to
`listen 127.0.0.1:443 ssl proxy_protocol;` (the PROXY header comes from HAProxy)
and keep the rest of the server block. Do not run two public 443 listeners.

## 7. Auto-restart after an upload

The worker regenerates `data/reload`. A systemd user path unit restarts the relay
when that file changes:

```bash
mkdir -p ~/.config/systemd/user
cp ~/relay/portal/systemd/banksia-relay-reload.* ~/.config/systemd/user/
systemctl --user daemon-reload
systemctl --user enable --now banksia-relay-reload.path
```

If user services stop when you log out:

```bash
sudo loginctl enable-linger "$USER"
```

Alternatively, restart manually after each upload:

```bash
cd ~/relay && docker compose restart relay
```

## 8. Creator onboarding (no operator action)

Once the provider listing is live, a creator never needs to contact the
operator:

1. They pay the relay subscription from the provider listing.
2. They open the listing's **Authorise** handoff in Banksia. The Vault
   dashboard is prefilled with the relay account and the provider upload URL.
3. They click **Create certificate**, approve the posting update, then click
   **Send bundle to relay**.

The dashboard then:

- calls `POST <upload_url>/api/claim` with the creator account,
- the portal scans the provider's recent payment history for the configured
  product and minimum amount,
- returns a 24-hour upload token,
- the dashboard encrypts the current period bundle to the relay's public bundle
  key and posts the v2 envelope with the token.

The worker writes the tenant files and restarts the relay. The creator does not
download a file, paste a passphrase, or wait for a human.

### Bundle formats

Managed uploads use the v2 public-key envelope (`banksia.vault.relay@2`):
P-256 ECDH with an ephemeral key, HKDF-SHA256 and AES-256-GCM. The portal
validates the envelope and writes it to the inbox without needing the private
key or a passphrase. The worker decrypts it with `RELAY_BUNDLE_PRIVATE_KEY`
(read from the process environment or the suite `RELAY_SECRET_FILE`,
`data/secrets.env`). For v2 tenants the per-tenant secret file contains only
`RELAY_POSTING_WIF`; no passphrase is written.

Legacy v1 passphrase envelopes (`banksia.vault.relay@1`) remain accepted. They
still require a passphrase at upload and retain `RELAY_BUNDLE_PASSPHRASE` in the
tenant secret file. The portal never stores or logs key material.

A v2 payload may include preissued `periodRings` (`{[YYYY-MM]: {ringKey,
ringId}}`) at the top level and inside each `tierKeys[tier]` set. The worker
stores the decrypted payload's `period` (not an envelope field) and records the
current `ringKid` plus whether preissued periods exist in the tenant state.
Managed dashboards can therefore ship the current period together with future
period rings, letting the relay rotate lazily instead of requiring a fresh
upload exactly at each UTC month boundary.

The portal's own page is a fallback for self-hosters and for creators whose
payment is outside the portal history window. They can open
`https://relay.ausbit.dev`, enter the paying account, and upload manually.

The manual operator fallback is still available:

```bash
cd ~/relay
docker compose exec portal node issue-token.mjs \
  --blog <blog> \
  --product <blog>/membership \
  --relay-account ausbit-relay \
  --hours 24
```

It prints a one-time link:

```text
https://relay.ausbit.dev/u/<token>
```

The link becomes used after a successful upload.

The portal matches `PORTAL_PROVIDER` / `PORTAL_PRODUCT` and requires at least
`PORTAL_MIN_AMOUNT` HBD. Keep those in `docker-compose.yml` aligned with the
provider listing and price.

`PORTAL_COMP_BLOGS` is an optional comma-separated allowlist of blog accounts
that the operator hosts for free. A comped blog can claim and upload without a
matching payment, and the worker never suspends it for an unpaid relay fee. It
is intended for the operator's own test or house blogs, not a public discount
path.

`PORTAL_HISTORY_PAGES` is how many 1000-entry pages of provider history the
claim endpoint scans (default 5). Raise it if the provider is very active and
creators wait longer than that to claim.

`PORTAL_ALLOWED_ORIGINS` is the comma-separated CORS allowlist for the in-app
upload. It defaults to `https://banksia.io`, `https://www.banksia.io` and local
development origins. Add any other Banksia deployment that should upload
directly.

## 9. Publish the provider listing

In Banksia, sign in as the provider account and open
`/settings/relay-provider`. Enter only:

- Relay account: `ausbit-relay`
- Price and billing period: `5.000 HBD`, monthly

The upload portal, live capacity, version and health are read from the relay
account's published status. Publish only after the relay is running and the
snapshot exists (step 11). The listing appears at
`/relays/<provider>/<permlink>` once indexed.

## 10. Manual end-to-end test

Do this before advertising the service. It uses a real payment, so it also
proves the billing path.

Preconditions:

- relay, portal and worker are healthy
- the provider listing is published (step 9) at the same price as
  `PORTAL_MIN_AMOUNT`
- the creator account has Vault enabled and a membership product
- the relay has capacity for one more tenant (`/api/status` ->
  `capacity.max`)

### 10.1 Check the public surface

```bash
curl -fsS http://127.0.0.1:8789/health
curl -fsS http://127.0.0.1:8792/api/status
curl -fsS https://relay.ausbit.dev/api/health
curl -fsS https://relay.ausbit.dev/api/status
```

The relay should report `ok: true`, the portal the tenant counts and a positive
`capacity.max`.

### 10.2 Publish the listing

Sign in as the provider account and open `/settings/relay-provider`:

- price `5.000 HBD`, monthly
- relay account `ausbit-relay`
- permlink `relay-service`

No URLs, feature list, onboarding mode or capacity are entered; they come from
the relay account status.

Approve the posting update and confirm the listing at
`/relays/<provider>/relay-service`.

### 10.3 Pay as the creator

1. Sign in as the test creator.
2. Open the listing and pay the 5 HBD recurrent subscription.
3. Approve it in the signing queue.
4. Wait for the payment to confirm, then open the listing again.

### 10.4 Connect the relay

1. Click **Connect @ausbit-relay**.
2. Unlock the vault.
3. Click **Create certificate** and approve the posting update.
4. Wait for the certificate to confirm.
5. Click **Send bundle to relay**.

If the app is not handy, the portal fallback is `https://relay.ausbit.dev`:
enter the paying account, then upload the bundle.

### 10.5 Verify the tenant

```bash
cd ~/relay
docker compose logs --tail=40 worker
docker compose logs --tail=40 relay
curl -fsS http://127.0.0.1:8789/health
```

Then read the on-chain snapshot:

```bash
python3 - <<'PY'
import json, urllib.request
req = urllib.request.Request(
    'https://api.hive.blog',
    data=json.dumps({
        'jsonrpc': '2.0', 'id': 1,
        'method': 'condenser_api.get_accounts',
        'params': [['ausbit-relay']]
    }).encode(),
    headers={'content-type': 'application/json'}
)
account = json.load(urllib.request.urlopen(req))['result'][0]
status = json.loads(account['posting_json_metadata'])['banksia.io']['vault_relay']
print(json.dumps(status, indent=2))
PY
```

Expected:

- worker logs `tenant ready`
- relay restarts and `/health` lists the tenant
- the on-chain snapshot shows `tenants: 1`, the blog in `relays`, and a capacity

### 10.6 Verify a grant

1. As a second account, subscribe to the creator's membership product.
2. Wait for the payment confirmation.
3. Watch the relay publish a bulletin:

```bash
docker compose logs -f relay | grep -i bulletin
```

4. Open the creator's membership page as the subscriber; the content unlocks
   without the creator dashboard being online.

### 10.7 Verify the audit

The worker audits payments every six hours. To run one cycle immediately:

```bash
cd ~/relay
docker compose run --rm worker node worker.mjs --once
docker compose logs --tail=20 worker
```

### 10.8 Clean up the test

- Revoke the relay certificate in the creator dashboard.
- Cancel the recurrent payment in `/orders`.
- To remove the tenant from the relay, remove its entry from
  `relay.config.json`, `data/relays/<blog>/` and `data/secrets/<blog>.env`, then
  restart the relay.

## 11. Live status

The relay also writes a snapshot into its own on-chain posting metadata, at
`posting_json_metadata["banksia.io"].vault_relay`. The Banksia directory reads
that account field; it never contacts the provider URL. The relay checks HP/RC
every 15 minutes (`statusCheckMs`) and writes only when the meaningful state
changes: version, restart, tenant count, capacity or health. This keeps capacity
current when stake or delegations move without a periodic broadcast.

`GET /api/status` remains a CORS-enabled summary for operators and the portal
page:

```json
{
  "ok": true,
  "provider": "ausbitbank",
  "relayAccount": "ausbit-relay",
  "version": "1.1.0",
  "uptimeSeconds": 3600,
  "tenants": { "total": 3, "active": 3, "overdue": 0, "suspended": 0 },
  "capacity": { "max": 25, "used": 3 },
  "relay": { "ok": true, "version": "0.2.0-rc.3", "uptimeSeconds": 3500 }
}
```

The portal reads the relay admin `/health` over the compose network and the
tenant states written by the worker. It caches for 10 seconds and still answers
when the relay is down (`relay: null`).

Capacity is derived from the relay account's current `max_rc`, so stake and
delegations raise it automatically. `PORTAL_MAX_TENANTS` is an optional ceiling
(0 means no ceiling). The claim endpoint refuses a new tenant when the active
count reaches the derived capacity.

## 12. Payment checks and suspension

The worker audits tenants every six hours (`AUDIT_MS`):

- It reads the provider account history once and keeps the newest relay product
  payment per payer.
- `paidThrough` is the payment time plus `PORTAL_RECURRENCE_HOURS`.
- Inside `PORTAL_GRACE_HOURS` (default 72) the tenant is reported `overdue` but
  stays active.
- After the grace window the tenant is removed from the relay config and the
  relay restarts. The bundle and per-tenant secret stay on disk (the
  passphrase only for legacy v1 tenants).
- A fresh payment restores the tenant automatically from the stored bundle, so
  the creator does not upload again.
- The same derived capacity gates new claims, so a full relay asks the creator
  to retry once the operator adds HP or delegations.

The creator-facing claim endpoint still issues a token for a new upload; a
creator who pays after suspension can also just click **Send bundle to relay**.

## 13. Auto-update

`portal/update.sh` checks the newest `v*` tag on GitHub, checks it out, rebuilds
the relay image, restarts it and verifies `/health`. It rolls back to the
previous commit when the new release does not become healthy.

```bash
cd ~/relay
./portal/update.sh --check
./portal/update.sh
./portal/install-update-timer.sh   # daily at 04:17 with jitter
```

The applied tag is stored in `~/relay/relay.version`.

## Operations

Daily:

- `docker compose ps` and `curl -fsS http://127.0.0.1:8789/health`
- check `data/status/*.json` for failed uploads
- check relay RC and certificate warnings

Weekly:

- `docker compose exec relay node dist/cli.js doctor --config /app/relay.config.json`
- back up the relay database and `data/secrets.env`
- review the portal tokens directory for unused tokens

Monthly:

- self-hosted tenants only: remind creators to export a new period bundle
  (managed creators rotate lazily on publish and the app uploads automatically)
- rotate operator secrets if needed
- verify a restore on a test tenant

Backups:

```bash
cd ~/relay
docker compose exec relay node dist/cli.js backup --config /app/relay.config.json --to /app/data/backup-$(date -u +%Y%m%d).sqlite
cp data/secrets.env /secure/relay-secrets-$(date -u +%Y%m%d).env
```

## Security boundaries

- The portal has no relay WIF, no relay bundle private key and no relay config
  write access.
- The worker has the WIF, the relay bundle private key (for v2 uploads) and
  config write access; it is a separate container.
- Tokens are 32-byte random, one-time and expire.
- Bundle data (and the passphrase for legacy v1 envelopes) is written to
  `data/inbox` at mode 0600 and removed after processing. Failed requests move
  to `data/inbox/failed` for inspection. A v2 tenant secret has no passphrase.
- The relay admin port is loopback-only and GET-only.
- The relay still holds content-key custody. A compromised relay can leak the
  archive or issue free grants, but cannot post as the creator or move funds.

## Troubleshooting

**Portal says “No relay payment found yet.”**
Wait for the payment to confirm. If it is older than the provider history window,
use the manual `issue-token.mjs` fallback.

**Portal says “This upload link is used.”**
Issue a fresh token; the old link is one-time.

**Worker logs “RELAY_POSTING_WIF is missing”.**
Check `data/secrets.env` still has the WIF and is readable by UID 10001.

**Uploads fail with a bundle private key error.**
Set `RELAY_BUNDLE_PRIVATE_KEY` in `data/secrets.env` (or the worker
environment) to the base64url 32-byte P-256 scalar matching the relay public
key used by the dashboard, and keep the file readable only by UID 10001. A v2
upload fails closed when the key is absent; v1 passphrase uploads continue to
work.

**Upload succeeds but the relay still uses the old bundle.**
Check the systemd path unit or restart `relay` manually.

**Relay `/health` is false.**
Check certificate expiry, bundle period, relay RC and the relay logs. A legacy
v1 bundle without preissued `periodRings` must have a period matching the
current UTC month; export and upload a fresh bundle when the month rolls over.
Managed v2 bundles carry preissued `periodRings`, which the relay rotates into
lazily; upload a fresh bundle before those periods are exhausted.

**Provider listing shows the empty state.**
The `vault-relay` tag does not exist until the first listing is published. Publish
the provider listing, then reload `/relays`.
