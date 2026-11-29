# Publishing a managed Vault relay listing

A managed relay is a normal **Hive Open Market subscription product** with a
`banksia_vault_relay` extension. Creators find active listings at `/relays`,
pay the provider, then use the **Connect** action to authorise the relay account
and send the encrypted bundle.

The listing is deliberately minimal. It names the **relay account** and the
price. The upload portal, live capacity, version and health are read from that
relay account's on-chain status metadata, so the operator never enters the same
information twice and the listing cannot advertise stale capacity.

## Before publishing

The relay must already be running and publishing its status:

```bash
curl -fsS http://127.0.0.1:8789/health
```

Read the relay account snapshot:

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
print(json.dumps(json.loads(account['posting_json_metadata'])['banksia.io']['vault_relay'], indent=2))
PY
```

The snapshot must include `portal`, `tenants`, `capacity.max_tenants` and a
recent `updated_at`. If the listing page says the relay has not published its
status, wait for the next check or restart the relay.

## Publish from the app

Sign in with the account that will receive the subscription and open
`/settings/relay-provider`. The form asks for:

- listing title (optional)
- price in HBD
- billing period
- relay Hive account

Queue the listing and approve the posting-key comment. It appears at
`/relays/<seller>/<permlink>` once indexed. The default permlink is
`relay-service`; republishing the same permlink updates the listing.

## What the listing contains

```json
{
  "content_type": "product",
  "version": 0.1,
  "currency": "HIVE:HBD",
  "price": 5,
  "subscription": 1,
  "subscription_recurrence": 730,
  "status": 1,
  "banksia_vault_relay": {
    "v": 2,
    "relay_account": "ausbit-relay",
    "status": 1
  }
}
```

- Price and recurrence are the only commercial terms.
- `relay_account` is the only technical field.
- The portal URL is `status.portal` on the relay account.
- Capacity is `status.capacity.max_tenants` and rises with HP and delegations.
- Health and version come from the same snapshot.
- v1 listings with `upload_url`, `features`, `region` or `max_blogs` are still
  read, but they are no longer produced and manual onboarding is not offered.

## Creator flow

1. Pay the subscription from the Hive account that owns the blog.
2. Open the listing and click **Connect @relay-account**.
3. The Vault dashboard creates the relay certificate.
4. Click **Send bundle to relay**; the app claims the payment, uploads the
   encrypted bundle and the relay adds the tenant automatically.

No email, operator token or manual handoff is involved. A full relay is reported
on the listing and claims are refused until the operator adds HP or delegations.

## Do not list a relay that is not ready

Do not publish until the host, relay account, portal, monitoring and support
channel are live. The listing itself no longer carries a support URL; creators
reach the provider through the Hive account shown on the listing and the
provider's profile.
