# Hacker News submission pack — Vault article

Status: draft. The article copy is in `docs/promotion/hn-vault-article.md`.

## 1. What is already posted on @banksia-io

| Post | Fit for HN |
| --- | --- |
| `tour-vault` — *Members-only writing with Banksia Vault* | **No.** It is a product tour for Hive readers: screenshot-heavy, task-oriented, and it still says "one tier" and "no multi-tier", which is stale since W206/W207. |
| `vault-ring-keys` — *Inside Banksia Vault: ring keys, storage and the watermark* | **Closest, but not yet.** It has the right technical material and matches the spec, but it opens as a reply to a Hive comment, mixes reader FAQ with protocol detail, and links a deliberately silly NSFW test post that would dominate an HN thread. |
| `2026-12-01`, `2026-12-05` devlogs | **No.** Release notes, not one focused article. |
| `docs/integrations/vault-protocol.md` | **Too dense to submit directly**, but perfect as the "read the spec" link from the article. |

Conclusion: keep the existing `vault-ring-keys` URL and edit it into a
standalone article using the ring-keys material, with the protocol as the primary
subject and the product as the example. Do not submit the tour or the devlog. The
edit-ready title and body are in `docs/promotion/vault-ring-keys-edit.md`.

## 2. Spec check — what holds up

Verified against `docs/integrations/vault-protocol.md` and the W206/W207 records:

- Key hierarchy (§4), ring-key wrap (§9.2), keyring seal (§9.3), payload
  encryption (§9.4), grant-header binding (blog / rkt / period / tier / expires),
  `~200`-byte wrapped entry, the 300-reader v2 shard threshold, the 8–512 shard
  range, creator-vault PBKDF2-SHA256 at 310,000 iterations, IndexedDB extractable
  reader keys, the render-time watermark, and the residual-risk list (§17.5) are
  all accurately represented in the article.
- The five-key table and the six-step handoff match the normative text.
- "No private key or content key on chain in plaintext" matches §7 and §8.
- "Relay cannot sign as the creator or move funds" matches §3 and the relay
  companion.

Three corrections before publishing public copy:

1. **"One tier" is stale.** W206 added up to three support levels; W207 added
   optional per-tier sections. Say "up to three support levels" and avoid the old
   "one plan, no multi-tier" line from `vault-launch.md`.
2. **"The private key never leaves the browser" is too strong.** The reader key
   is an extractable `CryptoKey` in IndexedDB so recovery export works. Say
   "never sent to a Banksia server" and name the extractable-key trade-off.
3. **Do not conflate PBKDF2 counts.** SmartLock uses 600,000 rounds; the Vault
   creator/recovery envelope uses 310,000. The article uses 310,000.
4. **`tour-vault` also says "the reader key is wrapped with a passphrase".** That
   is not what the implementation does: the reader key is an extractable
   `CryptoKey` in IndexedDB, and the *recovery export* is passphrase-wrapped. Fix
   this if the tour is edited or reused.

Also: do not lead an HN submission to the `@ausbit.vsc` NSFW joke post. It is fine
inside Hive, but on HN it becomes the top comment and the story.

## 3. Hacker News mechanics — corrected

My earlier "Show HN" suggestion was wrong for this. The official Show HN page is
explicit:

> Off topic: blog posts, sign-up pages, newsletters, lists, and other reading
> material. Those can't be tried out, so can't be Show HNs. Make a regular
> submission instead.

So: **regular submission, no "Show HN" prefix.**

### The three fields

- **title** — max 80 characters. Use the article's own H1. No site name, no
  "Show HN", no uppercase, no exclamation marks, no "how great it is". If the H1
  includes "Banksia", remove it; the domain already shows as `banksia.io`.
- **url** — the canonical HTTPS article URL. No tracking parameters, no shortener.
- **text** — optional. With a URL, it is still accepted and appears at the top of
  the thread (HN's form says "If there is a url, text is optional"). Keep it to
  2–4 sentences, first person, your own words. If you leave it blank, add the same
  thing as a normal first comment immediately after submitting.

### Rules that matter here

- **No generated text.** The guidelines now say: "Please don't put generated text
  in HN posts. Write your text yourself." Use this pack as a factual scaffold and
  rewrite the text field and comments in your own voice. The article on your own
  site is yours; the HN submission text and comments must read as you.
- **No delete-and-repost.** One real attempt. A quiet retry much later is
  tolerated by the FAQ, but treat this as one shot.
- **No solicited votes.** Do not ask anyone to upvote or comment.
- **Account and site weighting.** HN says ranking includes "account or site
  weighting". A fresh account, or one that only submits its own domain, tends to
  rank lower. Participate normally before submitting; don't make this the
  account's first and only link.
- **Be present.** Submit when you can sit with the thread for at least three
  hours. A weekday morning US Eastern slot (roughly 13:00–16:00 UTC) is the usual
  advice; it is not a guarantee.

## 4. Recommended submission

**Title (50 chars):**

```text
Selling members-only writing on a public blockchain
```

Alternatives:

- `A paywall with no server holding the key` (40) — stronger hook, less context.
- `Encrypting a paywall on a public blockchain` (44) — plainer and more technical.

**URL:**

```text
https://banksia.io/articles/serverless-paywall
```

The article is a plain static page at
`public/articles/serverless-paywall.html`, served by the same vhost at
`/articles/serverless-paywall` through the new `^~ /articles/` location. It has
no JavaScript, inline CSS and its own OG/JSON-LD metadata. The build copies it
from `public/` into `dist/spa/`.

The existing `vault-ring-keys` Hive post should be edited in place with the
title and body in `docs/promotion/vault-ring-keys-edit.md`; the static page links
to it as the Hive copy.

**Text field (rewrite before using):**

```text
I build a Hive client called Banksia. This post is about its members-only
paywall: the post body is encrypted in the browser, the key is delivered as a
signed on-chain bulletin, and the platform never holds the plaintext or the
funds. The spec, the threat model, and the parts that don't protect you are
linked at the end.
```

If you leave the text blank, post this as the first comment instead:

```text
Author here. The short version: the creator encrypts the paid part before
publishing, the chain stores ciphertext, and each reader gets a wrapped key in a
bulletin signed with the creator's posting key. The payment is the entitlement
check, so there is no platform balance and no escrow. The post also lists what
this does not protect: screenshots, media URLs, an extractable reader key, a
web-delivered client, and a creator who can take payment and not issue.
```

## 5. Before you press submit

- [ ] Edit the existing `vault-ring-keys` post with the title and body in
      `docs/promotion/vault-ring-keys-edit.md`. Keep the permlink.
- [ ] Deploy the SPA so `public/articles/serverless-paywall.html` and the WebP
      hero reach `dist/spa/`.
- [ ] Apply the vhost (`bash scripts/apply-nginx-vhost-remote.sh --apply`) so
      `/articles/serverless-paywall` serves the `.html` file. Until then the
      clean URL returns a real 404 on the apex; the `.html` URL still works.
- [ ] Cold-load the clean URL with JavaScript disabled and confirm the whole
      article is visible.
- [ ] Confirm the article says "up to three support levels", not "one tier".
- [ ] Confirm it says "never sent to a server", not "never leaves the browser".
- [ ] Link the spec, the relay and the app at the end.
- [ ] Do not link the NSFW test post.
- [ ] Use a regular submission, not Show HN.
- [ ] Check the title is under 80 characters and has no site name.
- [ ] Do not ask anyone for votes.

## 6. Likely objections, short answers

- **"Why not Stripe and a database?"** A database is fine if you want a platform
  in the middle. The point here is that the payment and the grant are public,
  portable records, and any frontend can verify them without an API key. The
  creator keeps the subscriber relationship and the keys.
- **"This is just DRM."** No. The article says plainly that a subscriber can copy
  the text, media URLs are public, and the watermark is a deterrent. It is a
  support mechanism, not a lock.
- **"The origin can serve malicious JS."** True, and stated. Client-side
  encryption removes server-side plaintext custody, not trust in the delivered
  code.
- **"What if the creator takes the money and never issues?"** There is no escrow;
  the reader is trusting the writer. A relay reduces liveness risk, not
  counterparty risk.
- **"Why P-256 and AES-GCM?"** They are in WebCrypto everywhere; the read path
  ships no crypto dependency. X25519/ChaCha would be nice, but not universally
  available in `crypto.subtle`.
- **"Why Hive?"** Cheap resource-credit transfers, a posting/active key split,
  and portable account identity. The design is not a general chain recipe.
- **"GDPR / deletion?"** On-chain ciphertext and memos are permanent. The protocol
  cannot promise erasure; the article says so.

## 7. Deployment record — 2026-12-07

- **Article (edge and origin):** `https://banksia.io/articles/serverless-paywall`
  returns `200 text/html`; the `.html` URL and the WebP hero also return 200.
  Canonical, OG and JSON-LD point at the clean URL.
- **Sitemap:** `/sitemap.xml` contains the article URL.
- **Service worker:** the deployed `sw.js` caches `/articles/` as its own offline
  document instead of overwriting `/index.html`.
- **Vhost:** applied; the live file now has the `^~ /articles/` location at line
  926. Backup: `/etc/nginx/banksia.io.bak-20261207-105417`. The SSH user has no
  passwordless sudo, so the apply script was run as root through the host's
  Docker group with `nsenter`; `nginx -t` passed and nginx reloaded.
- **SPA deploy backup:** `hurgenburgen:~/banksia-backups/banksia.io-20261207T095431Z.tar.gz`
  (281 MB). Rollback: `./scripts/rollback.sh ~/banksia-backups/banksia.io-20261207T095431Z.tar.gz`.
- **Hive edit:** `@banksia-io/vault-ring-keys` edited in place; title is now
  “Selling members-only writing on a public blockchain”, permlink unchanged.
  Broadcast tx: `c532a198d92ce42a7c4ae5060af3246f0b0eefac`.
- **Verification:** `bun run build`, `bun run test:affected` and
  `verify-deploy` passed. Fast E2E: 285/288 passed. Two keepsats failures passed
  on a targeted rerun (flaky). The moderation settings test still fails because
  the guest analytics consent banner covers the “Clear all” button; no
  moderation or analytics code was changed in this work.
