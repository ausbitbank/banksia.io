---
title: Building a paywall where the server never sees the plaintext
published: true
description: How Banksia Vault encrypts members-only posts on Hive, delivers decryption keys as signed on-chain grants, and why it still isn't DRM.
tags: webdev, security, crypto, opensource
canonical_url: https://banksia.io/articles/serverless-paywall
cover_image: https://banksia.io/statics/articles/serverless-paywall.webp
---

I build a Hive client called Banksia. A normal paywall is a server-side secret:
the platform stores the article, checks whether the reader has paid, and only
then sends the text. On a public blockchain that model falls apart. The post is
public, the payment is public, and there is no platform that should be trusted
with the content.

So we did it the other way round. The creator encrypts the members-only part in
the browser *before* publishing. The chain stores ciphertext. The decryption key
is never held by a server; it is delivered to each reader as a signed on-chain
object, wrapped to a key pair that stays in the reader's browser.

**TL;DR:** no token, no platform balance, no escrow, and no server holding the
key. The rest of this post is the key handoff, the on-chain format, and the parts
that don't protect you.

## What is actually on chain

Three objects:

1. **The post.** `json_metadata.banksia_vault` carries the ciphertext, IV,
   plaintext hash, byte count and key id. The public teaser stays in the normal
   post body.
2. **The product.** A normal Hive Open Market post carries the price and
   recurrence. Payment is an ordinary HBD `transfer` or `recurrent_transfer` to
   the creator; the memo carries the product, plan and the reader's public key.
3. **The bulletin.** A comment signed with the creator's posting key. It carries
   the keyring, sealed once, and one wrapped ring key per reader.

A tiered post payload looks roughly like this:

```json
{
  "v": 2,
  "mode": "section",
  "sections": [
    {
      "id": "main",
      "tier": "member",
      "kid": "2026-12",
      "iv": "…",
      "ct": "…",
      "hash": "sha256:…",
      "bytes": 1234
    }
  ]
}
```

No content key, ring key or private key is written on chain in plaintext. The
posting key signs; it is never used as an encryption key. Vault keys are
deliberately not derived from Hive posting, active or memo keys.

## Five keys

| Key | Type | Lives in | Job |
| --- | --- | --- | --- |
| Content key | AES-256-GCM, 32 bytes, one per month | Keyring, creator vault | Encrypts the post payload |
| Keyring | JSON map of month → content key | Sealed in the bulletin | Lets a member read current and past posts |
| Ring key | AES-256-GCM, 32 bytes, rotated monthly | Creator vault; wrapped per reader | Seals the keyring |
| Reader key | P-256 ECDH key pair | Reader's browser | Receives the wrapped ring key |
| Signing key | Hive posting key | Creator wallet (or certified relay) | Signs the bulletin |

The Vault path is WebCrypto only: P-256 ECDH, HKDF-SHA256, AES-256-GCM,
SHA-256. A reader needs no crypto library.

## The handoff

1. The reader's browser generates a P-256 key pair. The private key is never sent
   to a Banksia server.
2. The reader pays in HBD. The memo contains the product, plan and the reader's
   public key.
3. The creator, or an optional relay, verifies the recipient, amount, recurrence,
   memo and transaction id against the product post. A reused transaction id
   cannot produce a second grant.
4. The creator wraps the current ring key to the reader.
5. The creator publishes the bulletin: the keyring sealed once, plus one wrapped
   ring key per reader. The per-reader entry is about 200 bytes.
6. The reader verifies the signature and expiry, unwraps the ring key, decrypts
   the keyring, selects the content key for the post, decrypts the payload, and
   checks the plaintext hash and byte count. Any failure falls back to the
   paywall. No partial plaintext is rendered.

Step 4 is the interesting one. Simplified:

```text
shared  = ECDH(ephemeral_private, reader_public)
salt    = epk || reader_public || "banksia.vault.wrap.v1"
info    = canonical_json({ blog, rkt, period, tier, expires })
kek     = HKDF-SHA256(shared, salt, info)
wrapped = AES-256-GCM(kek, iv, aad=info, ring_key)
```

The grant header `{blog, rkt, period, tier, expires}` is both the HKDF `info` and
the AES-GCM AAD, so a wrapped key cannot be moved to another blog, month, tier or
expiry. The reader's thumbprint `rkt` is the first 8 bytes of SHA-256 over the
public point; it identifies the grant without being a secret.

The keyring is sealed once per bulletin, not once per reader. Above 300 active
readers the issuer switches to a signed sharded bulletin; a reader fetches only
the shard its thumbprint maps to.

## Why use a chain at all

You could build this on a database and Stripe. The difference is what the
database implies: the platform holds the subscriber list, the entitlement check
and the content. Here the payment is the entitlement record. The creator's
posting key signs the grants. The reader can pay from any Hive wallet, and a
different frontend can verify the same objects without asking Banksia for
permission.

That portability is the point. The protocol is a spec, not an API. It only works
because Hive has cheap resource-credit transfers and a key hierarchy that
separates posting from active authority. It is not a general recipe for every
chain.

## What it does not protect

- **Copying.** A subscriber can screenshot or re-share the text. The render-time
  watermark (`Licensed to @reader · YYYY-MM`) makes a leak traceable. It is not
  DRM.
- **Media.** Text and links are encrypted; image and video URLs are not. Do not
  put private media behind the paywall.
- **Metadata.** The existence of the post, the price and the payment are public.
  This is not an anonymity system.
- **The reader key.** It is stored as an extractable `CryptoKey` in IndexedDB so
  recovery export works. Any script on the same origin can read it while the
  page is open.
- **The origin.** The app is web-delivered, so you trust the origin to serve
  honest JavaScript. Client-side encryption removes the need to trust a server
  with plaintext at rest; it does not remove trust in the code.
- **The creator.** A creator can accept a payment and never issue the grant, or
  disappear. There is no escrow and no platform to appeal to. That is the
  trade-off of paying a writer directly.
- **Creator liveness.** On the base path, access is issued by an open dashboard
  or a relay. A relay adds a trusted party for availability and key custody: it
  can leak the keyring or issue free grants, but it cannot sign as the creator or
  move funds.
- **Deletion.** On-chain data is permanent. Ciphertext and memos cannot be
  erased on request.

## Two things that were harder than the crypto

The first was issuance. A keyring that grows with the archive makes every
bulletin bigger, which is why the sharded format exists. The second was making
failure boring: every read path has to fall back to the paywall without rendering
half a post.

## Open problems

- Encrypted media, so a premium post can include a private image.
- Re-encrypting an archive after a key leak without republishing every post.
- Non-extractable reader keys with a recovery path that does not weaken the key.
- Making issuance work when the creator is offline without adding a trusted relay.
- Payment history at scale; the current reader walks bounded Hive history.

## Status

Vault is live for Banksia blogs. It is text-first, HBD-only and deliberately
small: up to three support levels, optional per-tier sections, no trials, no
annual plans, no fiat checkout. Custom domains stay read-only for premium
content; members read on the apex.

The base protocol is `banksia.vault@1`, with a v2 sharded-bulletin extension and
an optional relay companion. The reference implementation is a Vue app, but the
read path needs only Hive RPC reads and WebCrypto.

The spec is the real artifact. It has the wire format, test vectors, the
normative JSON schemas and a security checklist:

- Protocol: <https://github.com/ausbitbank/banksia.io/blob/master/docs/integrations/vault-protocol.md>
- Optional relay: <https://github.com/ausbitbank/banksia-vault-relay>
- Live article: <https://banksia.io/articles/serverless-paywall>

If you want to break it, the threat model and the open problems are the places
to start. Happy to answer questions in the comments.
