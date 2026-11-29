# Banksia Vault relay portal

A small tokenised upload portal for the managed Banksia Vault relay on
`hurgenburgen`. It is intentionally separate from the relay's GET-only admin
surface:

- The **portal** accepts an encrypted bundle from a creator with a one-time
  token.
- The **worker** turns the accepted bundle into a relay tenant, writes the
  per-tenant secret and config, and asks the host to restart the relay.
- The relay itself remains the only process with the relay posting key.

The relay account on chain is **`ausbit-relay`**. There is no
`ausbitbank-relay` account; use `ausbit-relay` everywhere.

The current hurgenburgen deployment uses:

- Provider account: `ausbitbank`
- Relay account: `ausbit-relay`
- First smoke tenant: `ausbit.vsc` / `ausbit.vsc/membership`
- Portal origin: `https://relay.banksia.io`
- Relay admin: `127.0.0.1:8789`
- Portal: `127.0.0.1:8792`

## Server layout

```text
/home/ausbitbank/relay/
  docker-compose.yml          # deploy/relay-portal/docker-compose.example.yml
  relay/                      # git clone of banksia-vault-relay
  portal/                     # deploy/relay-portal from the Banksia repo
  data/                       # runtime state, owned by 10001:10001
  relay.config.json           # created by relay init
  first-bundle.json           # temporary first tenant bundle
```

The portal is public at **https://relay.banksia.io**; the relay admin stays on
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
`nginx.conf.example` to `/etc/nginx/sites-enabled/relay.banksia.io` when you get
to step 6.

Build the images:

```bash
cd ~/relay
docker compose build
```

## 2. Create the first creator bundle

Do this in the Banksia app as the creator:

1. Enable Vault and publish the membership product for the blog.
2. Open **Vault dashboard → Advanced tools → Relay**.
3. Enter `ausbit-relay` as the relay account and create the certificate.
4. Export the relay bundle with a strong passphrase.
5. Copy `banksia-relay-<blog>-<period>.json` to
   `~/relay/first-bundle.json`.

The certificate must be on chain before the relay starts. The relay checks it
every cycle and stops issuing if it is missing, expired or revoked.

## 3. Initialise the relay

`init` asks for the relay posting WIF and the bundle passphrase. Run it in a
TTY; never paste the WIF into chat or a ticket.

```bash
cd ~/relay
touch relay.config.json

docker run --rm -it \
  -v "$PWD/data:/app/data" \
  -v "$PWD/relay.config.json:/app/relay.config.json" \
  -v "$PWD/first-bundle.json:/app/first-bundle.json:ro" \
  banksia-vault-relay:local init \
  --blog <blog> \
  --product <blog>/membership \
  --relay-account ausbit-relay \
  --bundle /app/first-bundle.json \
  --admin-host 0.0.0.0 \
  --admin-port 8789

chown -R 10001:10001 data relay.config.json
```

This writes:

- `relay.config.json`
- `data/relay-bundle.json`
- `data/secrets.env` containing the relay WIF, bundle passphrase and admin token

The worker reads the WIF from `data/secrets.env` and copies it only into the
per-tenant secret files it creates.

## 4. Start the stack

```bash
cd ~/relay
docker compose up -d
docker compose ps
curl -fsS http://127.0.0.1:8789/health
```

The first relay can take a cycle to read the certificate, product and payments.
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

`relay.banksia.io` already resolves through the `*.banksia.io` wildcard and is
covered by the existing `banksia-wildcard` certificate.

```bash
sudo cp ~/relay/portal/nginx.conf.example /etc/nginx/sites-enabled/relay.banksia.io
sudo nginx -t
sudo systemctl reload nginx
curl -fsS https://relay.banksia.io/api/health
```

If Cloudflare has a `*.banksia.io` redirect or page rule, exclude
`relay.banksia.io` or add a DNS record pointing at the origin.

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
sudo loginctl enable-linger ausbitbank
```

Alternatively, restart manually after each upload:

```bash
cd ~/relay && docker compose restart relay
```

## 8. Issue an upload link after payment

After verifying a creator’s relay subscription payment:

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
https://relay.banksia.io/u/<token>
```

Send it to the creator. The link is valid for 24 hours and becomes used after a
successful upload.

## 9. Publish the provider listing

In Banksia, sign in as the provider account and open
`/settings/relay-provider`. Use:

- Relay account: `ausbit-relay`
- Upload URL: `https://relay.banksia.io`
- Onboarding: **Upload portal**
- Support/docs: the real support channel and this runbook
- Price and billing period: whatever you decide to charge

The listing appears at `/relays/<provider>/<permlink>` once indexed.

## 10. First end-to-end tenant test

Use a test blog you control:

1. Pay the relay subscription from the creator account.
2. Open the Vault dashboard, authorise `ausbit-relay`, and export the bundle.
3. Issue an upload token and open the link.
4. Upload the bundle and passphrase.
5. Watch the worker:

   ```bash
   docker compose logs -f worker
   ```

6. Watch the relay restart and become healthy:

   ```bash
   docker compose logs -f relay
   curl -fsS http://127.0.0.1:8789/health
   ```

7. Publish a membership payment from a second account and confirm the relay
   issues the grant.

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

- remind creators to export a new period bundle
- rotate operator secrets if needed
- verify a restore on a test tenant

Backups:

```bash
cd ~/relay
docker compose exec relay node dist/cli.js backup --config /app/relay.config.json --to /app/data/backup-$(date -u +%Y%m%d).sqlite
cp data/secrets.env /secure/relay-secrets-$(date -u +%Y%m%d).env
```

## Security boundaries

- The portal has no relay WIF and no relay config write access.
- The worker has the WIF and config write access; it is a separate container.
- Tokens are 32-byte random, one-time and expire.
- Bundle/passphrase data is written to `data/inbox` at mode 0600 and removed
  after processing. Failed requests move to `data/inbox/failed` for inspection.
- The relay admin port is loopback-only and GET-only.
- The relay still holds content-key custody. A compromised relay can leak the
  archive or issue free grants, but cannot post as the creator or move funds.

## Troubleshooting

**Portal says “This upload link is used.”**
Issue a fresh token; the old link is one-time.

**Worker logs “RELAY_POSTING_WIF is missing”.**
Check `data/secrets.env` still has the WIF and is readable by UID 10001.

**Upload succeeds but the relay still uses the old bundle.**
Check the systemd path unit or restart `relay` manually.

**Relay `/health` is false.**
Check certificate expiry, bundle period, relay RC and the relay logs. The bundle
period must match the current UTC month; export and upload a fresh bundle when
the month rolls over.

**Provider listing shows the empty state.**
The `vault-relay` tag does not exist until the first listing is published. Publish
the provider listing, then reload `/relays`.
