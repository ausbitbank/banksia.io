# Edit the existing `vault-ring-keys` post

Use the Hive editor's **Edit** action on the existing post. Keep the permlink
`vault-ring-keys`; only the title and body change.

- **Title:** `Selling members-only writing on a public blockchain`
- **Permlink:** `vault-ring-keys` (unchanged)
- **Tags:** keep the existing tags (`vault`, `hive`, `privacy`, `devlog` or the
  current set)
- **Preview description:** `A paywall with no server holding the key, no escrow
  and no platform cut. How the Vault protocol encrypts members-only posts on Hive
  and delivers keys as signed on-chain bulletins.`
- **Hero image:** keep the existing `banksiakeys_cleanup.png` banner

The body below is ready to paste. It is the same article as
`docs/promotion/hn-vault-article.md`, adapted for Hive (the title lives in the
separate title field, Hive links are on `banksia.io`, and the opening no longer
answers a comment thread).

---

![A banksia flower inside an open vault door, with a ring of keys in the foreground](https://images.hive.blog/DQmayrWTMicEtf6mGP8CjsgdecbGV81Kn6UxYCBrcsz93Xu/banksiakeys_cleanup.png)

*A paywall with no server holding the key, no escrow and no platform cut.*

## The obvious problem

A normal paywall is a server-side secret. The platform stores the article,
checks whether the reader has paid, and only then sends the text. On a public
blockchain that model falls apart: the post is public, the payment is public,
and there is no platform that should be trusted with the content.

Banksia Vault does it the other way round. The creator encrypts the
members-only part in the browser before publishing. The chain stores ciphertext.
The decryption key is never held by a server; it is delivered to each reader as
a signed on-chain object, wrapped to a key pair that stays in the reader's
browser.

That gives a paywall with no platform balance, no escrow and a 0% cut. It is not
DRM, and the limits matter as much as the design.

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

The reader key is long-lived per device and origin, not derived from a Hive key.
Changing your Hive posting, active or memo keys does not rotate it or invalidate
a grant.

## The handoff

1. The reader's browser generates a P-256 key pair. The private key is never
   sent to a Banksia server.
2. The reader pays in HBD. The memo contains the product, plan and the reader's
   public key.
3. The creator, or an optional relay, verifies the recipient, amount,
   recurrence, memo and transaction id against the product post. A reused
   transaction id cannot produce a second grant.
4. The creator wraps the current ring key to the reader: ephemeral P-256 ECDH,
   HKDF-SHA256, then AES-256-GCM. The grant header
   `{blog, rkt, period, tier, expires}` is both the HKDF info and the AES-GCM
   AAD, so a wrapped key cannot be moved to another blog, month, tier or expiry.
5. The creator publishes the bulletin: the keyring sealed once, plus one wrapped
   ring key per reader. The per-reader entry is about 200 bytes.
6. The reader verifies the signature and expiry, unwraps the ring key, decrypts
   the keyring, selects the content key for the post, decrypts the payload, and
   checks the plaintext hash and byte count. Any failure falls back to the
   paywall. No partial plaintext is rendered.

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
- **Reader key loss or replacement.** Access is bound to the P-256 reader key in
  this browser, not to your Hive keys. Changing your Hive posting, active or
  memo keys does not affect a grant. If the reader key is lost or replaced — a
  new browser, cleared storage, a lost device — old wrapped entries no longer
  match. Restore it from the recovery file, or register the new device and wait
  for the creator or relay to wrap the current ring key to it. Banksia's
  rotation action registers the new key before switching, so the current key
  keeps working until the new grant is seen. Finishing the rotation marks the
  old key revoked, so it stops receiving new grants even if it was the payment
  key. The bulletin carries the cumulative keyring, so one new wrap restores the
  archive. If the creator is offline, the plan has expired, and no copy of the
  old key exists, the new device cannot be restored.
- **Post-quantum.** AES-256-GCM content encryption is not meaningfully weakened
  by Grover's algorithm. The P-256 ECDH wrap and the secp256k1 bulletin
  signature are vulnerable to a future quantum computer, and wrapped keys
  stored on chain create a harvest-now-decrypt-later risk for long-lived
  archives. A hybrid post-quantum KEM is on the roadmap; Hive's account
  signatures require a network-wide migration.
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
- Stable reader keys across devices (for example a passkey/PRF-derived key) and
  a first-class rotation flow that cannot lock a reader out.
- Post-quantum hybrid wrapping for new bulletins, and a migration path for
  existing wrapped keys.
- Making issuance work when the creator is offline without adding a trusted
  relay.
- Payment history at scale; the current reader walks bounded Hive history.

## Status

Vault is live for Banksia blogs. It is text-first, HBD-only and deliberately
small: up to three support levels, optional per-tier sections, no trials, no
annual plans, no fiat checkout. Custom domains stay read-only for premium
content; members read on the apex.

The base protocol is `banksia.vault@1`, with a v2 sharded-bulletin extension and
an optional relay companion. The spec, test vectors and security checklist are in
the repository. The reference implementation is a Vue app, but the read path
needs only Hive RPC reads and WebCrypto.

## Try it, or read the spec

- Creators: [settings/blog/vault](https://banksia.io/settings/blog/vault)
- Readers: [subscriptions](https://banksia.io/subscriptions)
- Which blogs have memberships: [blogs](https://banksia.io/blogs)
- Protocol, test vectors and security checklist: [Banksia Vault protocol (`banksia.vault@1`)](https://github.com/ausbitbank/banksia.io/blob/master/docs/integrations/vault-protocol.md)
- Optional self-hosted relay: [ausbitbank/banksia-vault-relay](https://github.com/ausbitbank/banksia-vault-relay)
- Bugs and questions: [open an issue](https://github.com/ausbitbank/banksia.io/issues)

Thanks to @vikisecrets, whose question about ring keys started this write-up.
