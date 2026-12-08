# Encrypted on-chain paid content — upstream alignment brief

Date: 2026-12-08
Status: **position paper, no runtime change.** Prepared before the upstream design
doc lands.
Base: `7cad2a77`.
Related: [`members-only-content.md`](members-only-content.md),
[`vault-protocol.md`](../integrations/vault-protocol.md),
[`core-dev-meetings-2026.md`](core-dev-meetings-2026.md) §7,
[`W216`](../workstreams/W216-core-dev-follow-ups.md).

## Why

At core dev meeting #80, howo said he is drafting a design doc for encrypted
on-chain paid content (Patreon/Substack style, paid in HBD). Banksia Vault already
ships a working envelope over on-chain posts: AES-256-GCM content, P-256
ECDH + HKDF-SHA256 key wrapping, a signed bulletin, and an HBD payment memo.

If Vault posts can be read by any client that implements the upstream spec, the
crypto stops being a Banksia-only feature and becomes a content standard. That is
the strongest available moat: a creator can publish once and every compliant
reader can unlock, and Banksia is the reference implementation rather than a
walled garden.

This brief records what to align, what to keep, and what to ask before changing a
single wire field. It deliberately does **not** invent the upstream format.

## 1. Summary

- The primitives are commodity; the envelope is the product. Upstream will almost
  certainly use AES-GCM and some HKDF/ECDH construction. Matching those is not
  the hard part.
- The hard part is **key delivery and entitlement**: who gets a key, how it is
  addressed, when it expires, and how a payment proves the right to it.
- Recommendation: **align on the content envelope, keep key delivery as a
  profile.** Standardise the payload object and its AAD. Do not force the
  upstream spec to adopt the Banksia bulletin model, and do not let a minimal
  upstream key path replace it.
- Implementation shape: **dual-read, single-write** during the transition. A
  Banksia post carries the converged payload object plus the existing
  `banksia_vault` metadata; a reader accepts either. One ciphertext, not two.
- The upstream draft should be treated as an input to a versioned profile
  (`banksia.vault@1` → a neutral profile), not as a rewrite of the deployed
  protocol.

## 2. What Vault already implements

The deployed envelope has four on-chain objects. All are documented in
[`vault-protocol.md`](../integrations/vault-protocol.md) §7.

| Object | Location | Role |
| --- | --- | --- |
| Blog config | `posting_json_metadata["banksia.io"].blog.vault` | Public plan pointer, price copy, container and revocation list. Never grants access. |
| Premium post | `json_metadata.banksia_vault` | Teaser stays in the body; ciphertext, `kid`, `mode`, tier and paywall copy live here. `v: 2` adds per-tier `sections`. |
| Payload parts | `json_metadata.banksia_vault_payload` on companion comments | Large payloads split on UTF-8 boundaries; `parts` in the post metadata points at them. |
| Bulletin | `json_metadata.banksia_vault_bulletin` (v1) or manifest + shards (v2) | Sealed keyring plus one wrapped `K_ring` per reader, signed by the creator (or a certified relay). |

Supporting objects: the HOM product post is the payment source of truth
(`banksia_vault_product` extension), the reader key registry lives in the
reader's account metadata, and the payment memo carries the reader public key.

### 2.1 Cryptographic constants

| Purpose | Value |
| --- | --- |
| Content / keyring cipher | `A256GCM` (AES-256-GCM, 128-bit tag appended) |
| Ring-key wrap | `P256-HKDF-SHA256-A256GCM` |
| Wrap HKDF salt | `epk ‖ readerPublicRaw ‖ UTF8("banksia.vault.wrap.v1")` |
| Wrap HKDF info **and** GCM AAD | `UTF8(canonicalJson({blog, rkt, period, tier, expires}))` |
| Content AAD | `UTF8("banksia.vault.content.v1|" + blog + "|" + permlink + "|" + kid + "|" + mode)` |
| Keyring AAD | `UTF8("banksia.vault.keyring.v1|" + blog + "|" + period [+ "|" + tier])` |
| Bulletin signature | `banksia.vault.bulletin.v1|<canonicalJson(payload)>` (`v2` for shards) |
| Reader thumbprint | `SHA-256(0x04‖x‖y)[0..8]`, hex `rkt` or base64url `rktB64u` |
| Encoding | base64url, no padding; `hash` is `sha256:<hex>` (base64url accepted) |
| Compression | `comp: "gzip"` before encryption, only when strictly smaller; `bytes`/`hash` over the uncompressed text |
| Size bounds | 500,000 plaintext bytes/post, 32 parts, 1 MiB decompression cap |

Key delivery is per reader and per period: the creator seals `K_ring` once, wraps
it to every active reader key, signs the bulletin, and the reader unwraps with a
P-256 key whose public half travelled in the payment memo. Reader keys never
leave the browser, and no memo-key encryption is used.

## 3. Three layers, three different answers

Alignment must be decided per layer. Treating "the spec" as one thing is how a
working product gets flattened into a demo.

### Layer A — content payload envelope (standardise)

This is the part worth converging. It is a self-describing object:

```json
{
  "alg": "A256GCM",
  "iv": "base64url-12-bytes",
  "ct": "base64url-ciphertext-with-tag",
  "comp": "gzip",
  "cbytes": 4096,
  "bytes": 18432,
  "hash": "sha256:…",
  "kid": "2026-11",
  "mode": "section"
}
```

If the upstream spec uses different field names, a translation shim is cheap and
lossless. The non-negotiable properties are:

- AEAD with the header bound into the AAD, not just the ciphertext.
- The AAD must include the **post identity** (`blog`, `permlink`) and the key
  selector (`kid`). If the upstream AAD omits the permlink, a ciphertext can be
  replayed under another post; that is a security regression, not a style
  difference.
- `bytes`/`hash` cover the uncompressed plaintext, so a reader can reject a
  truncated or swapped payload before rendering.
- Fail closed on unknown `v`, `alg`, `comp` or a bad tag. Never render partial
  plaintext.

### Layer B — key delivery and entitlement (keep as a profile)

This is where a generic spec is likely to be thinner than Vault:

- Vault supports **multiple reader devices** and **recurring subscription** grants.
- Grants are **time-bound** (`expires`) and bound to blog/period/tier, so a
  wrapped key cannot be moved.
- **Rotation** is the revocation mechanism; omitting a reader from the next
  bulletin stops future keyrings.
- **Relay issuance** lets a creator go offline without handing over the posting
  key.

A minimal upstream model (one shared key, delivered once, no expiry) can still
carry Vault content if it is treated as *one key-delivery mechanism among
others*. The reverse is not true: collapsing Vault into a single-shared-key model
would lose revocation, tiers and offline issuance.

The upstream spec should therefore allow **indirection**: a signed grant document
that names its recipients, rather than mandating a specific transport (memo,
comment, or account metadata). Banksia's bulletin is one implementation of that
indirection; a simpler client can implement another.

### Layer C — payment and product (reuse HOM)

Vault already reuses Hive Open Market for discovery and payment: a product post
is the sole source of truth for recipient, amount, currency and recurrence, and
the memo extends it with a public reader key. Any upstream spec that invents a
parallel shop or a second price source creates a reconciliation problem.

The memo extension is the smallest possible interop surface:

```json
{ "product": "alice/membership", "quantity": 1,
  "banksia": { "v": 1, "plan": "member", "reader_key": "p256:…",
               "sub": "random-128-bit-id", "gift_for": null } }
```

An upstream spec can ignore the `banksia` object, or define a neutral sibling
that carries the same public key. Both can coexist in one memo under the 2 KB
limit.

## 4. Mapping table

Current Banksia value → what an upstream reader needs. "His call" means the
neutral name should come from the upstream draft, not from us.

| Banksia | Neutral concept | Notes |
| --- | --- | --- |
| `json_metadata.banksia_vault` | Encrypted-content metadata namespace | His call. We can dual-write a neutral sibling and keep the Banksia one for existing readers. |
| `v`, `mode`, `kid`, `iv`, `ct`, `parts` | Envelope version, insertion mode, key id, IV, ciphertext/parts | `mode` is Banksia-specific (`section` marker vs whole post); a neutral spec may only need "where the plaintext goes". |
| `alg: "A256GCM"` | AEAD algorithm id | Keep the exact string or map it; do not accept an unknown value. |
| `comp`, `cbytes` | Pre-encryption compression | Additive, already fail-closed. Optional upstream. |
| `bytes`, `hash` | Plaintext length + integrity | Must cover the uncompressed text. |
| `tier` | Entitlement tier hint | Banksia binds it into the wrap AAD; a neutral spec needs a stable tier id if it supports tiers at all. |
| `banksia_vault_bulletin` + `keyring`/`entries` | Signed key-delivery document | This is the profile. Do not require it; allow it. |
| `P256-HKDF-SHA256-A256GCM` wrap + `rkt` | Recipient-addressed key wrap | If upstream picks X25519/age/ECIES, keep P-256 for the WebCrypto path and shim at the key-delivery layer. |
| Payment memo `banksia.reader_key` | Public recipient key in the payment | The cheapest interop point; a neutral field can sit beside it. |
| HOM product + `banksia_vault_product` | Payment source of truth | Reuse HOM; do not create a second price source. |
| `banksia.io.blog.vault` | Public plan/config pointer | Discovery only; never entitlement. |

## 5. Recommended transition

1. **Wait for the draft, then diff, not rewrite.** Map his fields against §2 and
   classify each as same / rename / missing / conflicting. Only "conflicting"
   needs a decision.
2. **Extract the payload envelope.** If his names differ, add a pure
   encode/decode adapter around the existing `vaultPayload.js` shape. The
   crypto module already exposes exactly the needed primitives; no new
   dependency.
3. **Dual-read, single-write.** Write one ciphertext plus both metadata objects
   during the transition. A Banksia reader prefers `banksia_vault`; an upstream
   reader reads the neutral object. Do not publish two ciphertexts.
4. **Keep the bulletin as the Banksia profile.** A reader that cannot verify a
   bulletin still shows the paywall; it never falls back to partial plaintext.
5. **Version the profile, not the payload.** A neutral envelope can stay `v: 1`
   while the Banksia entitlement profile advances. A change to signed fields or
   AAD still takes a new protocol version, per §2 of the protocol.
6. **Only then touch the reader.** The read path is the compatibility boundary;
   the writer can keep emitting the current format until the upstream reader is
   proven in the interop matrix.

## 6. Risks and non-negotiables

- **AAD replay.** If the upstream AAD drops `permlink` (or `blog`), a ciphertext
  becomes portable across posts. Keep post identity in the AAD even if it means a
  Banksia-specific wrapper.
- **Key delivery inversion.** A spec that puts a shared content key in the memo,
  or encrypts to the account memo key, cannot support per-device grants,
  expiry or offline relay issuance. Do not adopt it as the only path.
- **Crypto portability.** P-256 is chosen because WebCrypto covers it everywhere.
  X25519/ML-KEM may be fine for a native client but would end the "reader needs
  only WebCrypto" property unless we ship a library. Keep the algorithm id in the
  envelope so the choice is explicit.
- **Transport limits.** Inline `json_metadata` vs companion comments is a Hive
  resource decision, not a crypto one. A spec that assumes one transaction per
  post will not carry a 500 KB essay; keep the parts model available.
- **Namespacing and discovery.** Two metadata objects must not fight over edit
  preservation. Writers MUST preserve unknown sibling metadata, as the current
  protocol already requires.
- **Money truth.** Never derive price, recipient or recurrence from the content
  envelope. The HOM product post stays authoritative.
- **Failure mode.** Unknown `v`/`alg`/`comp`, a bad signature, a bad tag or an
  expired grant all fail closed to the paywall. No partial plaintext, ever.

## 7. Questions for the upstream author

Send these before the doc hardens; each one changes the shape of the mapping.

1. **Recipients.** One shared content key, or one key per recipient/device? If
   shared, how is a device added or removed without republishing?
2. **Lifetime.** Is a key permanent once paid, or time-bound? Is there a
   revocation or rotation story?
3. **Delivery.** Where does the key live — payment memo, a comment, account
   metadata, or an encrypted-to-account path? Is a signed grant document allowed
   as indirection?
4. **Payment.** One-shot transfer only, or `recurrent_transfer`? Is there a
   product/plan object, and is it HOM or a new format?
5. **Authority.** Which Hive key signs the grant, and is there a domain-separated
   signature prefix? Does a relay/delegate signer need support?
6. **Tiers.** Are tiers in scope at the key level, or is each tier a separate
   product?
7. **Transport.** Inline metadata or companion comments? Is compression in scope?
   What are the size bounds?
8. **Naming.** `banksia.vault@1` vs a neutral `hive.vault@1` (or similar). A
   neutral name is more adoptable; Banksia can remain the reference
   implementation.
9. **Crypto.** P-256 ECDH + HKDF-SHA256 + AES-GCM, or X25519/ML-KEM? If the
   latter, is a WebCrypto-only client still a target?
10. **Interop test.** Will the draft publish fixed vectors for the wrap, the
    content AAD and the signature payload? Without vectors, "compatible" is a
    claim, not a test.

## 8. Next steps

- [ ] Diff the upstream draft against §2 and §4; label each field same / rename /
      missing / conflict.
- [ ] Decide whether the neutral namespace is a sibling of `banksia_vault` or a
      replacement for new posts.
- [ ] Write fixed interop vectors for the payload AAD (blog, permlink, kid, mode),
      the wrap salt/info and the bulletin signature payload.
- [ ] Add a dual-read fixture to `tests/unit/vault-vectors.spec.js` before any
      writer change.
- [ ] Add a slice to `W216` when the draft exists; this brief is the input, not
      the implementation.

## Non-goals

- No runtime change in this document.
- No second ciphertext, no parallel price source, no server-side key custody.
- No claim that the upstream spec will adopt the Banksia bulletin model. The
  recommendation is the opposite: standardise the payload, profile the delivery.
