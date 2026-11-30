# Custom-domain product listing

The product is published by `@banksia-io`. It is a normal Hive Open Market
subscription, so it is discoverable by other HOM clients; the Banksia `/domains`
page adds the hostname/DNS/payment context that a generic cart cannot carry.

The seller account must exist and be controlled by the operator before the
product can be published. Payments go directly to that account; the control
plane only reads its public history.

## Publish

```bash
# Print the exact operation; sign/broadcast with your normal tool.
bun scripts/publish-custom-domain-product.mjs --status 2 --price 3.000

# Or sign and broadcast locally with the @banksia-io posting key.
read -s HIVE_POSTING_WIF && export HIVE_POSTING_WIF
bun scripts/publish-custom-domain-product.mjs --broadcast --status 2 --price 3.000

# After a successful live test, re-publish the same post with status 1.
bun scripts/publish-custom-domain-product.mjs --broadcast --status 1 --price 3.000
```

The broadcast helper verifies that the WIF is the posting key for `@banksia-io`
before signing. It never prints, stores or accepts the WIF as a CLI argument.
The second operation edits the same post because author, parent and permlink
match.

## Metadata

```json
{
  "content_type": "product",
  "version": 0.1,
  "currency": "HIVE:HBD",
  "price": 3,
  "subscription": 1,
  "subscription_recurrence": 730,
  "status": 1,
  "tags": ["custom-domain", "hosting", "service"],
  "banksia_custom_domain": {
    "v": 1,
    "plan": "domain",
    "recurrence": 730,
    "executions": 24
  }
}
```

- `price` is the monthly HBD amount. Change it by editing the product post.
- `subscription_recurrence` is 730 hours.
- `executions` is the total number of monthly payments. 24 is the maximum for a
  730-hour recurrence under Hive's 730-day cap.
- The first month is an immediate `transfer`; the remaining 23 are a
  `recurrent_transfer`.

## Annual product

The annual plan is a separate one-time prepaid product:

```bash
# Inactive while the edge is tested
bun scripts/publish-custom-domain-product.mjs \
  --one-time --status 2

# After a successful test
bun scripts/publish-custom-domain-product.mjs \
  --one-time --status 1
```

It uses permlink `custom-domain-annual`, price `30.000 HBD`, a 12-month
`period_hours: 8760`, and `one_time: true`. The payment path is one `transfer`;
no `recurrent_transfer` is created. The `/domains` page shows both plans and
uses the selected product in the claim and payment memo.

## Customer-facing copy

### Custom domains for your Banksia blog

Serve your Banksia blog on a domain you already own. This is not a domain
registration: you keep your registrar, DNS and renewal. Banksia serves the
read-only blog and manages the TLS certificate.

- **Price:** 3.000 HBD per month, or 30.000 HBD for 12 months prepaid.
- **Billing:** monthly is the first month now plus 23 scheduled payments; the
  annual plan is one payment with no automatic renewal.
- **Renewals:** `/domains` shows the paid-through date and days remaining, and
  whether a recurring Hive plan exists. You can top up manually or create a
  recurring plan. Hive schedules the first automatic payment 730 hours after
  creation, so top up manually first if your current period ends sooner.
- **Grace:** 24 hours before an overdue notice; 7 days before suspension.
- **Included:** one hostname, automatic HTTPS, the blog themes/posts/RSS/sitemap
  and status in `/domains`.
- **DNS:** subdomain `CNAME` to `domains.banksia.io`; apex `A`/`AAAA` to the
  ingress addresses shown in the checkout; plus
  `TXT _banksia.<host>` = `banksia-verify=<your-hive-account>`. DNS-only while
  the certificate is issued.
- **Read-only:** signing, wallet and premium membership unlocks stay on
  `banksia.io`.
- **Cancel:** cancel the recurring HBD payment in your Hive wallet. The current
  period remains active, followed by the 24-hour grace and 7-day cutoff.
- **One hostname:** `example.com` and `www.example.com` are separate claims.
- **Control:** you must control both the Hive blog account and the domain DNS.

## Refunds and support

Refunds are manual from `@banksia-io`; the product does not promise an automated
refund. Support must verify:

1. the Hive account and on-chain `customDomain` declaration;
2. the DNS CNAME/A/AAAA answer;
3. the incoming `transfer` or `fill_recurrent_transfer` memo and amount;
4. the claim status in `/api/domains/status?host=…`.

Never ask for a Hive key, domain registrar password or DNS account password.

## Abuse

Custom domains are a stronger impersonation surface than a `*.banksia.io`
subdomain. Keep an acceptable-use/takedown process for phishing, trademark and
impersonation reports. Suspension is immediate at the control-plane/edge layer;
the read-only blog rule means no wallet or signing surface is exposed.
