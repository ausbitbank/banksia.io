# Custom blog domains — protocol and operations

Status: implemented in W137. This document describes the non-Cloudflare,
Caddy-on-demand-TLS path. It is the normative reference for the claim, payment
and lifecycle contracts; `deploy/custom-domains/README.md` is the installer's
quick start.

## Why this is not a domain sale

Banksia never becomes the registrar. The customer keeps the domain, pays their
own renewal and controls DNS. Banksia sells one **custom hostname hosting**
subscription and terminates TLS for that hostname.

The blog remains read-only. Custom domains do not load the wallet, signing
queue or Vault reader key; premium reads deep-link to `banksia.io`.

## Claim model

A hostname is attached only when three independent facts agree:

1. **Blog ownership.** The Hive account declares the hostname in
   `posting_json_metadata["banksia.io"].blog.customDomain` using the posting
   key. This is the same field the blog settings page already validates.
2. **DNS control.** The hostname resolves to the Banksia custom-domain ingress
   (a `CNAME` to `domains.banksia.io`, or `A`/`AAAA` records matching the
   configured ingress addresses), and a `TXT` record at `_banksia.<host>`
   contains `banksia-verify=<account>`. Apex domains use the address path
   because most DNS providers cannot put a CNAME at the root. The TXT proof is
   required because DNS alone cannot distinguish two Hive accounts that both
   declare the same hostname.
3. **Payment.** The blog account pays `@banksia-io` a Hive Open Market
   subscription whose memo carries the same hostname.

The control plane is unauthenticated for claim creation because the on-chain
declaration is the authorisation. The payment must come from the blog account;
gifted domains are intentionally out of scope for v1.

## Product

The product is a normal HOM product published by `@banksia-io`:

```json
{
  "content_type": "product",
  "version": 0.1,
  "currency": "HIVE:HBD",
  "price": 5,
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

The product post is the only source of truth for price, recurrence and the
scheduled payment count. `blog.customDomain` is never a price input.

### Payment shape

A Hive `recurrent_transfer` is a plan, not an immediate payment. The subscribe
flow therefore queues two operations with the same memo:

```text
1. transfer            -> one month now
2. recurrent_transfer  -> 23 scheduled monthly payments
```

The memo is:

```json
{
  "product": "banksia-io/custom-domain",
  "quantity": 1,
  "banksia": {
    "v": 1,
    "kind": "custom_domain",
    "plan": "domain",
    "blog": "alice",
    "host": "blog.example.com"
  }
}
```

Only `transfer` and `fill_recurrent_transfer` move money. The control plane
ignores the plan-creation `recurrent_transfer`; counting it would activate a
domain before any HBD moved.

Hive limits a recurrent transfer to 730 days. At 730-hour recurrence the maximum
is 24 monthly executions. The initial transfer plus 23 fills covers 24 months;
the owner re-subscribes after that. There is no indefinite auto-renewal on Hive.

## Lifecycle

All times are derived from verified payment history, not from a local invoice
record.

```text
base        = max(paidThrough, payment time)
paidThrough = base + periods × recurrence
grace       = paidThrough + 24 hours
degraded    = paidThrough + 24h .. paidThrough + 7 days
suspended   = paidThrough + 7 days .. paidThrough + 37 days
released    = after retention, or an explicit on-chain clear
```

Paying early therefore adds the new period to the end of the current one; unused
days are never forfeited. A payment that arrives after the period has ended
extends from the payment time instead.

| State | Blog | TLS / certificate | Banner |
| --- | --- | --- | --- |
| `pending` | Not served | No issuance | No |
| `active` | Served | Yes | No |
| `grace` | Served | Yes | No |
| `degraded` | Served | Yes | Yes |
| `suspended` | 402 suspended page | Yes, during retention | — |
| `released` | 410 gone | No renewal | — |

Keeping TLS alive during the suspended window is deliberate: the owner and
visitors should see a clear "suspended" page, not a certificate error. After the
retention window Caddy's `ask` denies renewal and the claim is released.

## Control plane API

The public API binds `127.0.0.1:8784`. nginx exposes it at `/api/domains` on the
apex. The ask listener is a separate loopback port (`8785`) and is never proxied
publicly.

| Method | Path | Purpose |
| --- | --- | --- |
| `GET` | `/api/domains/config` | Seller, product, CNAME target, ingress addresses, limits. |
| `GET` | `/api/domains/status?host=` | Public claim status. |
| `GET` | `/api/domains/list?account=` | Claims for one account. |
| `POST` | `/api/domains/claim` | `{ host, account }`; verifies the on-chain declaration. |
| `POST` | `/api/domains/verify` | Re-check DNS and the on-chain declaration. |
| `POST` | `/api/domains/release` | Admin: release with `Bearer` token. |
| `POST` | `/api/domains/tick` | Admin: run the poller now. |
| `GET` | `/ask?domain=` | Caddy on-demand TLS gate (8785 only). |

`/api/domains/claim` returns `428 onchain_pending` until the blog metadata
transaction confirms. The UI polls this route after queueing the update.

## Store

`domains.json` is the durable record:

```json
{
  "version": 1,
  "claims": {
    "blog.example.com": {
      "host": "blog.example.com",
      "account": "alice",
      "status": "active",
      "product": "banksia-io/custom-domain",
      "price": 5,
      "paidThrough": "2026-12-01T00:00:00.000Z",
      "lastPaidAt": "2026-11-01T00:00:00.000Z",
      "lastTxid": "…",
      "dnsOk": true,
      "dnsCheckedAt": 1761955200000,
      "onchainSeenAt": 1761955200000,
      "createdAt": 1761955200000,
      "updatedAt": 1761955200000,
      "releasedAt": 0,
      "releaseReason": ""
    }
  },
  "payments": { "txid": { "…": "…" } },
  "events": []
}
```

Writes are atomic (temp file + fsync + rename). The metadata service reads the
same file with a short mtime cache. If the file is missing or corrupt, a request
carrying `X-Banksia-Custom-Domain: 1` gets a 503 page, never the explorer.

## Edge

- HAProxy owns the public `443` and reads only the TLS SNI. Existing Banksia
  and ausbit hostnames (plus `.banksia.io` and empty SNI) go to nginx on
  `127.0.0.1:443`; any other SNI goes to Caddy on `127.0.0.1:8444`.
- Caddy terminates customer TLS and proxies to nginx on `127.0.0.1:8080`.
- nginx accepts any Host (`server_name _`) and proxies page/feed requests to the
  metadata service with `X-Banksia-Custom-Domain: 1`.
- The metadata service resolves the Host to an account and injects
  `banksia-blog-account`, `banksia-blog-host`, `banksia-blog-status` and
  `banksia-custom-domain` meta tags into the SPA shell.
- The SPA reads those tags in `resolveAppBlogHost()`; the router picks the blog
  route table and the store loads the account.
- Custom domains do **not** register a service worker. This prevents cached
  content surviving a suspension or a domain transfer.
- nginx keeps all existing certificates. Caddy only obtains certificates for
  hostnames that are not in `known-hosts.txt` and are not under `.banksia.io`.

## Security invariants

- No Hive keys in the control plane, metadata service or edge.
- A claim cannot be created for a hostname that another account owns, and the
  `_banksia.<host>` TXT proof must name the claiming account.
- `X-Banksia-Custom-Domain` is set only by the loopback nginx vhost; direct
  origin requests cannot forge it into the apex path.
- HSTS on customer domains is `max-age=31536000` only. Never
  `includeSubDomains` or `preload`: the apex policy would pin the customer's
  entire domain.
- The suspended page carries `noindex` and `no-store`.
- `/api/domains` is 404 on a custom-domain vhost.
- Caddy's ask endpoint allows only `active`, `grace`, `degraded` and retained
  `suspended` states.

## Operational notes

- `domains.banksia.io` must stay a **DNS-only** A/AAAA record to the HAProxy
  ingress. A Cloudflare-proxied target sends customer CNAMEs to Cloudflare, not
  HAProxy.
- HAProxy sends known hosts and empty SNI to nginx; only unknown SNI reaches
  Caddy. Add every new non-customer nginx hostname to `known-hosts.txt`.
- The control plane polls the seller's public account history. An idle tick
  asks for one filtered row; an active tick pages only `transfer` and
  `fill_recurrent_transfer` down to a stored cursor. `fill_recurrent_transfer`
  is virtual: Hive reports a zero txid, so the payment key is the
  account-history index. Rows waiting for DNS or the on-chain declaration stay
  below the cursor and are retried. Ticks default to every 60 seconds, so a
  confirmed payment updates the paid-through date within about a minute.
- DNS is re-checked every 30 minutes and on-chain metadata every 6 hours by
  default. Both intervals are configurable.
- A price change does not break existing subscribers: the first payment stores
  the grandfathered price and renewals accept either that price or the current
  product price.
- The first payment and the recurring plan are two queue items. The UI tells the
  owner to approve both; the domain activates on the first transfer.
- Apex support works with A/AAAA records, which is the reason this path avoids
  Cloudflare for SaaS's Enterprise-only apex proxying.
- Let's Encrypt rate limits matter at scale: 300 new orders per account every
  three hours, 50 certificates per registered domain per week, and five
  authorization failures per identifier per hour. Caddy's internal limiter and
  the control plane's claim requirement keep issuance intentional.
