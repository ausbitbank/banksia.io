# Banksia Vault protocol (`banksia.vault@1`)

**Status: final v1 specification with the v2 sharded-bulletin extension and
pre-encryption compression, 2026-11-29.** The protocol is implemented,
unit-tested, browser-tested and live-smoked in this repository. Relay/delegation
is an optional companion extension (`banksia.vault.relay@1`, see
[`vault-relay.md`](vault-relay.md), the
[relay repository protocol](https://github.com/ausbitbank/banksia-vault-relay/blob/main/docs/PROTOCOL-RELAY.md)
and the [hosting design](vault-relay-hosting.md)) and is not required by the
base reader.
Compression is additive (`comp: "gzip"`, `cbytes`) and keeps `v: 1`; see §9.5.1.
Encrypted media, multi-tier and claim codes remain reserved; see §15. A
security-audit checklist is in §17 and a frontend implementation checklist is in
§18.

This document specifies the wire format and cryptographic constructions for
Banksia Vault, the members-only content protocol for Banksia blogs. It is the
interop contract for any Hive frontend that wants to read a Banksia paywall, and
the reference for the Banksia implementation in:

- `src/services/vault/vaultCrypto.js`
- `src/services/vault/vaultEnvelope.js`
- `src/services/compression.js`
- `src/services/vault/vaultGrant.js`
- `src/services/vault/vaultPayload.js`
- `src/services/vault/vaultCompose.js`
- `src/services/vault/vaultUnlock.js`
- `src/services/vault/vaultKeys.js`
- `src/services/vault/vaultSettings.js`
- `src/services/vault/vaultProduct.js`
- `src/services/vault/vaultDevices.js`
- `src/services/vault/vaultBulletin.js`
- `src/services/vault/vaultRelay.js`

The design rationale, threat model and product decisions live in
[`docs/research/members-only-content.md`](../research/members-only-content.md).
This file is the build contract: exact schemas, byte layouts, AAD strings, limits
and test vectors.

---

## 0. Conformance

The key words **MUST**, **MUST NOT**, **SHOULD**, **SHOULD NOT** and **MAY** are
normative. A conforming implementation falls into one or more classes:

| Class | Must be able to |
| --- | --- |
| **Reader** | Detect `banksia_vault`, fetch and verify the bulletin, unwrap the ring key, verify/decrypt the payload, and render only the teaser when locked. |
| **Issuer** | Verify a payment, seal the keyring, wrap `K_ring` to each reader, sign the bulletin and publish it under the container. |
| **Writer** | Encrypt a section or whole post, write the public teaser and the `banksia_vault` metadata, and preserve Vault metadata on edit. |
| **Product host** | Publish/parse the HOM membership product and derive payment terms from it. |

A reader that cannot verify a signature, AAD binding or expiry MUST fail closed:
show the paywall or a generic error, never partial plaintext. Unknown optional
fields MAY be ignored; unknown `v`, `alg`, `mode`, `comp` or signature prefixes
MUST be rejected. A reader that cannot decompress a `comp: "gzip"` payload MUST
fail closed rather than render undecoded bytes. The protocol is deliberately
small enough that a reader needs only Hive RPC reads and WebCrypto.

---

## 0.1 Explain like I'm 5

Imagine you write a secret diary and want friends to read it for 5 HBD a month,
without hiring a security guard or building a clubhouse.

1. **The locked box.** You put the members-only text in a strong digital safe
   (AES-256-GCM) and leave a free teaser outside. Everyone can see the teaser and
   the locked box; only key holders can open it.
2. **The keychain.** Each month you make a fresh content key for that month's
   posts. You keep the monthly keys together in a keyring, and seal that keyring
   with a separate monthly ring key.
3. **The ticket.** A reader's browser makes a personal padlock-and-key pair
   (P-256). They pay you in HBD and put their **open padlock** (public key) in the
   payment memo.
4. **Handing over the key.** You verify the payment, seal the keyring once, and
   make a copy of the ring key that only opens with that reader's padlock. You
   publish the sealed keyring plus all the wrapped ring keys in a **bulletin**,
   signed with your Hive posting key.
5. **Reading the diary.** The reader's browser verifies your signature, uses
   their private key to open their copy of the ring key, decrypts the keyring,
   picks the content key for the post, and decrypts the text locally.

There is no Banksia server in the middle and no platform balance. The chain
stores the locked box, the wrapped keys and your signature. The trade-off is
that someone must issue the bulletin: in the base v1 path that is your open
dashboard (or an auto-issuing tab), while the optional `banksia.vault.relay@1`
companion can publish the same signed bulletin from its own account while you
are offline. It is not DRM: a subscriber can screenshot or re-share text, and
media URLs are not encrypted.

---

## 1. Scope

Vault has three jobs:

1. **Confidentiality.** Encrypt a premium section, or a whole post, before it is
   published. The plaintext never reaches a Banksia server.
2. **Entitlement.** Deliver the period key to a reader only through a
   creator-signed grant, derived from a verified on-chain payment.
3. **Portability.** Let a reader unlock without a Banksia account, and let any
   Hive frontend implement the same checks.

Payments are ordinary HBD `transfer` / `recurrent_transfer` operations. The
payment memo, the public post, the bulletin comment and the encrypted metadata
are the entire protocol. There is no Banksia server in the read path.

**Non-goals for v1:** encrypted media, trials, claim codes, annual passes,
metered paywalls, relay-hosted decryption, and any server-side key custody.
Gifts are issued only to a recipient's registered reader-device keys. Tiered
post sections use the additive v2 post envelope in §7.2; the relay grant format
already carries an explicit `tier` so a tier survives v2 shard compaction.

---

## 2. Versioning and compatibility

- Protocol identifier: `banksia.vault@1`.
- Most on-chain objects use `"v": 1`: blog `vault`, post `banksia_vault`, the
  payment memo's `banksia` object, the v1 bulletin, the reader registry and the
  delegation certificate.
- The **v2 sharded bulletin** uses `"v": 2` with a `banksia.vault.bulletin.v2`
  signature domain. A v2 reader accepts v1 and v2 bulletins; a v1 reader MUST
  reject a v2 manifest and fail closed.
- Readers MUST ignore unknown **sibling** fields they do not need, and MUST
  reject an unknown `v`. Unknown fields never grant access.
- `alg` values are exact, case-sensitive strings:
  - `A256GCM` — AES-256-GCM for payloads and the sealed keyring.
  - `P256-HKDF-SHA256-A256GCM` — the complete P-256 ECDH + HKDF-SHA256 +
    AES-256-GCM ring-key wrap. `A256GCM` is accepted on unwrap for leniency;
    new writers use the full construction name.
  - The creator/recovery envelope uses `PBKDF2-SHA256-A256GCM`.
  A reader MUST reject an unknown algorithm rather than guessing.
- Additive, backwards-compatible changes keep `v: 1`. Examples: a new optional
  display hint, a new optional bulletin field a reader may ignore, or a new
  `alg` that old readers reject while continuing to read old objects.
- Content, keyring and passphrase payloads may carry the optional `comp: "gzip"`
  field (and `cbytes`, the compressed byte length, on content payloads). This is
  additive and keeps `v: 1` / `alg: "A256GCM"`. `bytes` and `hash` always
  describe the **uncompressed** data. A reader that does not know `comp` decrypts
  compressed bytes and then fails the UTF-8 or hash check; it cannot render an
  empty or truncated post. Readers that know `comp` MUST bound decompression and
  reject an unknown value. See §9.5.1.
- A change that alters the meaning of a signed field, the AAD/HKDF input, the
  canonical-JSON rules, or the signature payload takes a new `v` **and** a new
  identifier (`banksia.vault@2`). Mixed-version readers must fail closed on the
  object they cannot verify.
- Writers MUST preserve `banksia_vault` and `banksia_vault_product` metadata
  they do not own when editing a post, unless the premium payload is
  deliberately re-encrypted or Vault is deliberately switched off.
- Unknown keys are rejected by the Banksia validators for creator-owned objects
  (`blog.vault`) so a newer client cannot silently lose configuration on the
  next write. Read paths are more lenient as described above.

---

## 3. Roles and authority matrix

| Action | Signer | Authority | Operation |
| --- | --- | --- | --- |
| Enable/disable Vault, price, product/container pointers | Creator | **Posting** | `account_update2` with `posting_json_metadata` and `json_metadata: ""` |
| Publish the membership product | Creator | **Posting** | `comment` (no `comment_options` required) |
| Publish the hidden grant container | Creator | **Posting** | `comment` as a reply under the product |
| Publish a premium post | Creator | **Posting** | `comment` with `json_metadata.banksia_vault` |
| Publish or replace a bulletin (self-sovereign) | Creator | **Posting** | `comment` under the container |
| Publish a bulletin (relay) | Relay account | **Posting** (relay's own key) | `comment` + delegation certificate — optional `banksia.vault.relay@1` |
| Subscribe (recurring) | Reader | **Active** | `recurrent_transfer` |
| Subscribe (one month / gift) | Reader | **Active** | `transfer` |
| Cancel | Reader | **Active** | `recurrent_transfer` with amount `0.000 HBD` for the matching plan |
| Register another reader key | Reader | **Posting** | `account_update2` device directory (or `custom_json` `banksia.vault.reader_key` for indexers) |
| Read / unlock | Nobody | **None** | Local decryption |
| Re-issue a grant | Creator / relay | **Posting** | New bulletin comment |

The creator never needs an active key to receive money. The relay never needs
the creator's key or any funds. The reader only needs an active key to pay.

The v1 beta's **auto-issue** is a client behaviour, not a new on-chain operation:
while the creator dashboard is open, visible and the vault is unlocked, it polls
payments and publishes the same posting-key-signed bulletin a manual click would.
An optional relay performs the same bulletin publication from its own dedicated
Hive account with a delegation certificate; it does not change the self-sovereign
reader's verification rules.

---

## 4. Key hierarchy

| Key | Type | Lifetime | Where it lives | Purpose |
| --- | --- | --- | --- | --- |
| **Content key** `K_kid` | AES-256-GCM, 32 raw bytes | One period (`YYYY-MM`) | Inside the keyring; creator vault | Encrypt post payloads for that `kid` |
| **Keyring** | JSON `{ "<kid>": "<base64url K_kid>" }` | Grows with the archive | Creator vault; sealed per bulletin | Lets a reader decrypt current and past posts |
| **Ring key** `K_ring` | AES-256-GCM, 32 raw bytes | One period, rotated monthly | Creator vault; wrapped per reader | Seals the keyring blob |
| **Reader key** | P-256 ECDH | Long-lived per device/origin | Reader browser | Receives a wrapped `K_ring` |
| **Vault passphrase** | User secret | Long-lived | Password manager | Encrypts the creator vault at rest |
| **Grant signing key** | Hive posting key (secp256k1) or delegated relay key | Long-lived / scoped | Creator / relay signer | Authenticates bulletins and grants |

Rules:

- Vault keys are **never** derived from Hive posting, active or memo keys.
- The creator's posting key signs; it is never used as an encryption key.
- The reader key is not a Hive account key. A reader may pay from any Hive
  account, including a custodial wallet, as long as the memo carries their
  public key.
- Every period has a fresh `K_kid` and a fresh `K_ring`. Old keyring entries are
  retained so members can read the archive.
- A reader key is scoped to an origin/device and, in the Banksia beta, to the
  Hive account that created it, so two accounts on one browser are separate
  subscribers with separate grants. A reader may use a key locally without
  signing in; registering it in the on-chain device directory requires a Hive
  account. The Banksia beta auto-unlocks only when a signed-in reader matches
  the key's account; otherwise the reader must use the explicit Restore action.
  Account scoping is a local privacy policy, not an on-chain entitlement check.
- A Hive account authority change is **not** a reader-key rotation. The reader
  key is a separate P-256 key; the payment memo and the account-metadata device
  registry survive a posting/active/memo key change. Rotating the reader key is
  a separate, explicit recovery event described in §9.7.
- The creator's product copy (`productTitle`, `productDescription`, `benefits`)
  is public advertising metadata. It never contains keys or entitlement.

---

## 5. Canonical JSON

All signed and hashed objects use canonical JSON:

1. Object keys are sorted lexicographically by **UTF-16 code units**
   (`Object.keys(value).sort()`).
2. No insignificant whitespace.
3. `JSON.stringify`-compatible string escaping (quotes, backslashes, control
   characters; UTF-8 output).
4. Arrays preserve order; object key order is irrelevant.
5. Numbers MUST be finite integers. Floats, `NaN`, `Infinity`, `undefined`,
   functions, symbols, `BigInt`, non-plain objects and cyclic structures are
   rejected.
6. `null`, booleans, strings, arrays and plain objects only.

Array order is part of the signed bytes. v2 shard writers MUST sort entry tuples
lexicographically by `rktB64u` before hashing or comparing a shard, so a
semantically unchanged shard keeps the same hash. Readers verify the shard in
the received order and MUST NOT reorder it before hashing.

Examples:

```js
canonicalJson({ b: 1, a: { d: 'x', c: [true, null, 'é'] }, n: -2 })
// {"a":{"c":[true,null,"é"],"d":"x"},"b":1,"n":-2}

canonicalJson({ z: 1, a: 2 }) === canonicalJson({ a: 2, z: 1 }) // true
```

The canonical form is the exact UTF-8 byte sequence used for hashing, HKDF
`info`, AES-GCM AAD and signature payloads.

---

## 6. Encoding primitives

### 6.1 Base64url

- RFC 4648 §5 alphabet: `A-Z a-z 0-9 - _`.
- **No padding** on output. Decoders MAY accept padded input.
- A malformed string (wrong alphabet, impossible length) is an error; it must not
  be silently truncated.

### 6.2 Reader public key

Canonical form: `p256:` + base64url of the 65-byte uncompressed point
`0x04 || x(32) || y(32)`.

Importers MUST accept `p256:<b64>`, bare base64url, raw bytes, an EC P-256 JWK,
or a `CryptoKey`. Import is the on-curve validation: an off-curve point fails.

### 6.3 IVs and salts

- AES-GCM IV: exactly **12 random bytes**, fresh for every encryption.
- PBKDF2 salt: **16 random bytes** when an envelope is created. The creator
  at-rest save path MAY reuse the stored salt for subsequent saves so the derived
  key can be cached; every encryption still uses a fresh IV. Exports and relay
  bundles use a fresh salt. See §8.1 and §15.17.
- AES-GCM tag: 128 bits, appended to the ciphertext by WebCrypto.

### 6.4 Hashes

- `sha256Bytes(value)`: SHA-256 over UTF-8 bytes (or raw bytes).
- `sha256Hex(value)`: lowercase hex.
- `sha256Base64Url(value)`: base64url, no padding.
- Plaintext hash field: `sha256:<64 lowercase hex>`. Readers MUST also accept a
  base64url-encoded 32-byte digest for interoperability.

---

## 7. On-chain structures

### 7.1 Blog metadata — `posting_json_metadata["banksia.io"].blog.vault`

Small, public, written with the posting key. It advertises the plan; it never
grants access and never contains keys.

```json
{
  "v": 1,
  "enabled": true,
  "product": "alice/membership",
  "container": "banksia-vault",
  "bulletin": { "author": "alice", "permlink": "vault-2026-11-3" },
  "price": "5.000 HBD",
  "period": "month",
  "recurrence": 730,
  "executions": 12,
  "archive": "all",
  "watermark": true,
  "productTitle": "Notes from the garden",
  "productDescription": "Weekly essays, field notes and the full archive.",
  "benefits": ["Weekly essays", "Full archive"],
  "revoked": [],
  "updatedAt": "2026-11-27T00:00:00Z"
}
```

- Shares the 12 KB blog-object budget with CSS and blocks; the encoded vault
  object is capped at 1,200 bytes and should stay around 500.
- `price` is a **display hint only**. The HOM product post is the payment source
  of truth; never charge from this field.
- `product` is `author/permlink`; `container` is a permlink on the creator's
  account.
- `bulletin` is a hint pointer (`{author, permlink}`) because comment permlinks are
  scoped to their author. Readers MUST also scan the container replies and use
  the newest valid bulletin, because a queued pointer write can be lost when a
  later account-metadata save carries a stale snapshot.
- `productTitle` is ≤ 80 plain-text characters, `productDescription` ≤ 600
  plain-text characters (newlines allowed, no HTML), and `benefits` is an array
  of at most six unique plain-text strings of ≤ 80 characters. They are copy for
  the product/subscribe page, not entitlement.
- `price` is display copy; the product post's `price` and
  `subscription_recurrence` are normative for payment.
- `revoked` is an optional array of at most 30 lowercase Hive accounts. It is a
  durable, public revocation list written with the creator's posting authority.
  Grant issuers MUST omit every listed account and all of its registered reader
  keys, including gift grants. An absent or empty list means no revocations. The
  relay reads this list (up to 1,000 entries for forward compatibility) before
  building a bulletin. A larger list needs a signed comment-based document.
- No entitlement, grant, reader key or private material may appear here.

### 7.2 Post metadata — `json_metadata.banksia_vault`

```json
{
  "banksia_vault": {
    "v": 1,
    "mode": "section",
    "alg": "A256GCM",
    "kid": "2026-11",
    "iv": "base64url-12-bytes",
    "ct": "base64url-ciphertext",
    "comp": "gzip",
    "cbytes": 4096,
    "hash": "sha256:0000000000000000000000000000000000000000000000000000000000000000",
    "bytes": 18432,
    "tier": "member",
    "price": "5.000 HBD",
    "product": "alice/membership",
    "container": "banksia-vault",
    "paywall": {
      "title": "Members-only",
      "body": "This section is for members.",
      "benefits": ["New essays every week", "Full archive", "Monthly Q&A"]
    }
  }
}
```

| Field | Rule |
| --- | --- |
| `v` | exactly `1` |
| `mode` | `section` or `post` |
| `alg` | exactly `A256GCM` |
| `kid` | `YYYY-MM` with month `01`–`12`; selects `K_kid` from the keyring |
| `iv` | required with `ct`; base64url of 12 bytes |
| `ct` | base64url ciphertext (including the 16-byte tag) |
| `comp` | optional; exactly `gzip`; only with inline `ct`, never with `parts` |
| `cbytes` | compressed byte length; required with `comp`, non-negative integer |
| `parts` | array of up to 32 companion-comment permlinks; mutually exclusive with `ct` |
| `hash` | `sha256:<hex>` (base64url digest also accepted) of the **uncompressed** plaintext |
| `bytes` | **uncompressed** plaintext UTF-8 byte length, non-negative integer |
| `tier` | short display hint, default `member`; the grant header truncates it to 64 characters |
| `price`, `product`, `container` | display/interop hints |
| `paywall` | `title ≤ 80`, `body ≤ 240`, `benefits ≤ 6 × 80` characters |

- The Banksia writer caps the whole premium plaintext at 500,000 bytes
  (`MAX_PLAINTEXT_BYTES`); another writer MAY choose a lower cap. Readers MAY
  accept a larger value from another writer if their own decompression bound
  allows it (the Banksia reader caps at 1 MiB assembled).
- `comp` is written only when gzip is strictly smaller. `cbytes` is the
  pre-encryption compressed length, so a reader can reject a tampered length
  before inflating the payload.
- The inline form and the companion-comment form share the same `K_kid` and the
  same content AAD. `comp`/`cbytes` belong to each actual ciphertext object: the
  inline metadata when `ct` is used, or each companion part when `parts` is used.

`mode: "section"`: the raw post body contains `<!--banksia:vault-->` where the
decrypted payload is inserted. Detect the marker in the **raw body before
rendering**; other frontends can ignore it.

`mode: "post"`: the public body is the teaser and the decrypted payload replaces
or follows it.

#### V2 tiered sections

A tiered post uses `v: 2` and replaces the top-level `kid`/`iv`/`ct`/`parts`
payload with an ordered `sections` array. Each section is independently
encrypted for one tier:

```json
{
  "banksia_vault": {
    "v": 2,
    "mode": "section",
    "alg": "A256GCM",
    "sections": [
      {
        "id": "main",
        "tier": "member",
        "kid": "2026-12",
        "iv": "base64url-12-bytes",
        "ct": "base64url-ciphertext",
        "hash": "sha256:…",
        "bytes": 1234
      },
      {
        "id": "patrons",
        "tier": "patron",
        "kid": "2026-12",
        "parts": ["field-notes-patrons-vault-1"],
        "hash": "sha256:…",
        "bytes": 4567
      }
    ],
    "paywall": { "title": "Members-only", "body": "Join", "benefits": ["…"] }
  }
}
```

- `sections` is non-empty (Banksia caps it at 12). Section ids match
  `^[a-z0-9][a-z0-9_-]{0,31}$` and are unique.
- Every section carries its own `tier`, `kid`, `hash` and `bytes`. It uses
  either inline `iv`/`ct` (with optional `comp`/`cbytes`) or `parts`.
- Section content AAD is
  `banksia.vault.content.v2|blog|permlink|kid|mode|tier|section`. A ciphertext
  moved to another section or tier fails the AES-GCM tag check.
- A reader needs a grant entry for that section's tier. Issuers SHOULD grant
  every inherited lower tier when a product declares `inherits`, so a patron
  purchase opens both `member` and `patron` sections.
- Missing/expired entries leave only that section locked; an accessible section
  still renders. A v1 reader MUST reject `v: 2` as unsupported rather than
  guessing.

Explicit marker: `<!--banksia:vault-->` (ASCII, no attributes).

For a companion-comment payload, `parts` lists permlinks on the **post author's**
account. Part `N` is named `<post-permlink>-vault-N` (for example
`field-notes-vault-1`), where `<post-permlink>` is truncated to 220 characters
before the suffix. The post permlink prefix namespaces the parts per post,
because a Hive permlink is unique per author and a bare `vault-payload-1` would
collide across posts. Each companion is a reply to the premium post and carries:

```json
{
  "banksia_vault_payload": {
    "alg": "A256GCM",
    "comp": "gzip",
    "iv": "base64url-12-bytes",
    "ct": "base64url-ciphertext",
    "bytes": 28000,
    "cbytes": 9000,
    "hash": "sha256:...",
    "part": 1,
    "parts": 2
  }
}
```

Every part uses the same `K_kid` and the **same** content AAD as the whole post
(§9.4). `comp`/`cbytes` are optional per part; a part that does not shrink stays
uncompressed. Readers MUST decrypt every listed part, decompress each part when
`comp` is present, verify every part hash and byte count, reject duplicate or
out-of-range part indices, concatenate in canonical `part` order, and verify the
post-level `hash` (hex or base64url) and `bytes` over the complete plaintext.
Implementations MUST fail closed on a missing, extra, duplicate or oversized
part; partial plaintext is never rendered.

Companion permlinks are deterministic for a post. When an edit still uses
companion transport, the writer reuses the same `<post>-vault-N` permlinks and
the `comment` operation **edits those comments in place** rather than creating
new ones. If the new payload needs fewer parts, the extra comments are no longer
listed in `parts` and readers ignore them; a writer MAY delete them. If it needs
more parts, the additional comments are new. This keeps the common re-encrypt
path from accumulating duplicate companion comments.

Metadata size is measured as the UTF-8 byte length of the JSON object.

### 7.3 Payment memo

Standard HOM memo plus a namespaced extension:

```json
{
  "product": "alice/membership",
  "quantity": 1,
  "banksia": {
    "v": 1,
    "plan": "member",
    "reader_key": "p256:base64url-uncompressed-point",
    "sub": "random-128-bit-id",
    "gift_for": null
  }
}
```

- Well under the 2,048-byte memo limit.
- `reader_key` is public. The private key never leaves the reader.
- Recurring: `to: alice`, `amount: "5.000 HBD"`, `recurrence: 730`,
  `executions: 12`.
- One-time: a normal `transfer` with the same memo.
- Cancel: `recurrent_transfer` with `amount: "0.000 HBD"` for the matching
  plan. Verified live on 2026-11-27 with the matching recipient, recurrence and
  memo (plan removed, tx `54f54837…`). The beta still warns in the confirmation
  dialog because a mismatched memo will not cancel.
- The recipient, amount and recurrence are derived from the on-chain product and
  blog account, never from URL parameters.
- `gift_for` marks a payment whose entitlement belongs to another account. A
  relay MAY hold the payment until that recipient registers a reader-device key
  for the blog, then wrap the ring key for every registered device. Before a
  device exists the payment is not entitlement; the relay retries it until the
  paid period expires. The creator dashboard still excludes gift payments from
  subscriber rows.
- Grant issuance MUST reject a transaction id that has already been used for a
  grant (`duplicate`). The beta scans the creator's account history, keeps a
  `Set` of txids and builds one subscriber row per reader key and payer account
  from the newest payment (a legacy device key shared by two accounts stays
  visible for both); it has no separate server-side replay ledger.
- One-time `transfer` payments must be within the 40-day acceptance window, and
  a `fill_recurrent_transfer` must carry a non-negative
  `remaining_executions`.
- Amounts are Hive asset strings matching `^\d+\.\d{3} (HBD|HIVE)$`; v1 accepts
  **HBD only** and compares the exact canonical label, never a float.
- `recurrence` is 24–8,760 hours and `executions` is 2–120. Hive additionally
  caps a recurrent transfer's total lifetime; writers SHOULD keep
  `recurrence * executions` within 730 days.
- Grants are time-bound capabilities: readers MUST honor `expires` and MUST NOT
  use a payment timestamp as a substitute. Issuers SHOULD set a recurring
  grant's expiry to `payment_time + recurrence hours + 24 hours grace`, and a
  one-time transfer to `payment_time + 31 days`, so a slightly late renewal does
  not lock a member out. The exact `expires` is signed and visible in the
  bulletin; readers do not recompute it.

### 7.4 Bulletin comment — `json_metadata.banksia_vault_bulletin`

A comment under the hidden container. Deterministic permlink:
`vault-<period>-<seq>` or `vault-<period>-<seq>-<part>`.

```json
{
  "banksia_vault_bulletin": {
    "v": 1,
    "blog": "alice",
    "period": "2026-11",
    "seq": 3,
    "issued": "2026-11-27T12:00:00Z",
    "keyring": {
      "alg": "A256GCM",
      "comp": "gzip",
      "iv": "base64url-12-bytes",
      "ct": "base64url-ciphertext"
    },
    "entries": [
      {
        "rkt": "a1b2c3d4e5f6a7b8",
        "alg": "P256-HKDF-SHA256-A256GCM",
        "epk": "base64url-65-byte-point",
        "iv": "base64url-12-bytes",
        "ct": "base64url-wrapped-ring-key",
        "tier": "member",
        "expires": "2026-12-27T12:00:00Z"
      }
    ],
    "claims": [],
    "signer": "alice",
    "delegation": null,
    "sig": "hex-signature"
  }
}
```

Validation:

- `v` is `1` or `2`. A v1 reader MUST reject `v: 2`; a v2 reader accepts both.
- `blog` is a valid Hive account name.
- `period` matches `/^\d{4}-(?:0[1-9]|1[0-2])$/`.
- `seq` is an integer `>= 1`.
- `keyring` is an object with `iv` and `ct` strings; `alg` defaults to `A256GCM`.
  `comp` may be `"gzip"`; unknown values are rejected.
- `entries` is an array. Malformed entries are dropped; `rkt` is 16 lowercase hex
  characters in the canonical form.
- `ringId` is an optional opaque, non-secret identifier for the ring key
  (random 256-bit base64url, or a SHA-256 of the random 256-bit ring key).
  Issuers use it to decide whether previously wrapped entries can be reused
  after a key rotation; readers ignore it.
- `claims` defaults to `[]`.
- `signer` is the creator account for a self-signed bulletin, or the dedicated
  relay Hive account for a delegated bulletin.
- `delegation` is the certificate hash/object when the signer is a relay,
  otherwise `null`.
- **Signer binding.** For a self-signed bulletin, `signer` MUST equal `blog`
  (case-insensitively) and the signature MUST verify against that account's
  posting authority. A bulletin whose `signer` is a different Hive account is
  valid only with a current delegation certificate that verifies against the
  blog's posting keys and names that relay account/key; see §7.6. The base v1
  reader rejects delegated bulletins (`delegation !== null`). A relay-aware
  reader MUST verify the creator certificate and relay authority before using a
  delegated bulletin, and MUST reject an arbitrary third-party signer.

`keyring.ct` is the sealed keyring blob, stored **once per bulletin**, not once
per reader. `entries[].ct` is the wrapped `K_ring` (≈200 bytes), not the keyring.
`keyring.comp` is optional and is written only when gzip is strictly smaller; a
reader that cannot decompress it MUST fail closed.

Signature payload (UTF-8):

```text
banksia.vault.bulletin.v1|<canonicalJson(bulletinPayloadObject)>
banksia.vault.bulletin.v2|<canonicalJson(bulletinPayloadObject)>   (v: 2)
```

`bulletinPayloadObject` is the bulletin **without `sig`**, with
`keyringHash = "sha256:" + hex(SHA-256(canonicalJson(keyring)))` inserted when a
keyring is present. `entries` are included verbatim. Verifiers MUST recompute
`keyringHash` from the received keyring and MUST ignore any inbound
`keyringHash`; an attacker-controlled hash is never trusted. Because the
keyring and entries are covered directly, swapping either invalidates the
signature.

A v1 new subscriber normally advances `seq`. The Banksia dashboard **reuses the
current bulletin permlink** when the current bulletin was authored by the same
signer: it edits that comment with the higher signed `seq` and skips the
`account_update2` pointer write. When the current bulletin belongs to another
signer (for example a relay), the client posts a new comment and updates the
pointer. The relay reuses its own current manifest permlink the same way, and
falls back to a new comment only when its previous manifest was deleted or never
existed. The signed inner `seq` is authoritative; the `-<seq>` suffix in a
permlink is only a hint and may not match after an in-place edit. A reader MUST therefore rank bulletins by the
inner `seq` (and period), never by the permlink suffix alone.

v2 already avoids re-posting unchanged shards; the remaining per-issuance cost
is the manifest plus any changed shard. Superseded comments are deleted after a
newer manifest is published (§7.4.2). The dashboard splits the list into parts
when it exceeds 300 entries or the ~60 KB part budget; v2 uses the sharded
manifest below. The **manifest** keeps the base permlink
`vault-<period>-<seq>` and contains the sealed keyring, an empty `entries` array,
and:

```text
{
  "parts": [
    { "permlink": "vault-2026-11-3-1", "hash": "sha256:<hex>", "entries": 300 },
    { "permlink": "vault-2026-11-3-2", "hash": "sha256:<hex>", "entries": 42 }
  ]
}
```

Each part is a reply under the container with
`json_metadata.banksia_vault_bulletin_part`:

```text
{
  "banksia_vault_bulletin_part": {
    "v": 1, "blog": "alice", "period": "2026-11", "seq": 3,
    "part": 1, "parts": 2,
    "entries": [ /* same entry shape */ ]
  }
}
```

The manifest signature covers `parts[].permlink`, `parts[].hash`,
`parts[].entries` and the sealed keyring. A reader MUST fetch every listed part,
require `part`/`parts` consistency, recompute
`sha256:<hex>(canonicalJson(partObject))` and compare it with the signed hash,
then concatenate entries in order. A missing, duplicate, reordered or tampered
part fails closed. The number of parts is limited only by Hive comment/RC limits
and the creator's patience; a practical bulletin is a few hundred readers per
part.

#### 7.4.1 v2 sharded bulletins

Above 300 active reader keys (or once a blog has adopted v2) the issuer uses a
signed, incremental shard manifest. The manifest keeps the pointer permlink
`vault-<period>-<seq>` and changes `v` to `2`:

```json
{
  "banksia_vault_bulletin": {
    "v": 2,
    "blog": "alice",
    "period": "2026-11",
    "seq": 4,
    "issued": "2026-11-28T00:00:00Z",
    "keyring": { "comp": "gzip", "iv": "base64url-12-bytes", "ct": "base64url-ciphertext" },
    "ringId": "base64url-32-byte-random-id",
    "shardCount": 64,
    "shards": [
      [0, 3, "base64url-32-byte-sha256"],
      [17, 1, "base64url-32-byte-sha256"]
    ],
    "signer": "alice",
    "sig": "hex-signature"
  }
}
```

- `shards` is `[index, revision, sha256Base64Url(canonicalJson(shard))]`.
- Only non-empty shards are listed; `shardCount` is the modulo width.
- The manifest has no `entries`. Readers MUST NOT require it in v2.
- The signature prefix is `banksia.vault.bulletin.v2|`. The keyring hash and all
  shard descriptors are covered.
- The issuer chooses a power-of-two `shardCount` near `ceil(entries / 200)`,
  from 8 to 512. At 1,000 readers that is 8 shards; at 10,000 it is 64; at
  100,000 it is 512. Manifests above 256 shards set `shardAlg: 2`; legacy
  manifests omit it and keep the first-byte plot.

Each shard is a comment under the container with `json_metadata.banksia_vault_shard`
and permlink `vault-<period>-s<index>-r<revision>`:

```json
{
  "banksia_vault_shard": {
    "v": 2,
    "blog": "alice",
    "period": "2026-11",
    "shard": 17,
    "rev": 1,
    "entries": [
      ["base64url-8-byte-rkt", "base64url-epk", "base64url-iv", "base64url-ct", 1798761600]
    ]
  }
}
```

- The tuple is `[rkt, epk, iv, ct, expiresEpochSeconds]` or
  `[rkt, epk, iv, ct, expiresEpochSeconds, tier]`. `rkt` is the 8-byte
  reader thumbprint encoded as 11-character base64url (`rktB64u`); `expires` is
  epoch seconds. `alg` defaults to `P256-HKDF-SHA256-A256GCM`; `tier` defaults
  to `member`, so a five-element tuple is a member grant and the sixth element
  is written only for a non-member tier. The tier is part of the HKDF info and
  AES-GCM AAD, so writers MUST preserve it exactly.
- Writers MUST sort tuples within a shard lexicographically by `rktB64u` before
  computing the shard hash or deciding whether the shard changed. Canonical JSON
  preserves array order, so an unsorted rewrite would cause needless revisions.
- Writers MUST wrap ring keys with the canonical `expires` string
  `new Date(value).toISOString()` (milliseconds), because the reader reconstructs
  the grant header from the expanded tuple.
- A reader derives the shard index from the thumbprint: legacy manifests (no
  `shardAlg`) use `firstRktByte % shardCount`; a manifest with `shardAlg: 2`
  uses the first 32 bits, `firstRktUint32 % shardCount`, so counts above 256 are
  fully addressable. It finds that descriptor in the signed manifest, fetches
  only that shard, verifies the content hash, then expands the tuple and unwraps
  `K_ring`. Other shards are not fetched.
- The creator dashboard passes `all: true` to merge every shard for display and
  incremental planning; it fetches shards with bounded concurrency.
- A relay-authored v2 manifest uses `signer` as the shard author. Readers MUST
  verify the delegation certificate before fetching any shard from the relay.

Incremental issuance:

1. The issuer reuses the already-wrapped entry only when the signed `ringId`,
   reader key and expiry instant are unchanged.
2. It groups entries by shard. A shard whose canonical entry list is unchanged
   keeps its revision, content hash and permlink.
3. A changed/new shard gets `rev + 1` and a new permlink/hash. A removed key is
   simply omitted from the new shard list; the old comment and unexpired grant
   remain on chain.
4. The new manifest is signed with a new `seq` and lists every non-empty shard.
5. Shard comments are published before the manifest so a reader never sees a
   signed pointer to a missing shard.

A v1 reader rejects a v2 manifest (unknown `v`) and stays locked. A v2 reader
continues to accept v1 single and part bulletins. Deploy v2 only when the client
population supports it; the base reader supports both.

#### 7.4.2 Bulletin reuse and cleanup

The protocol permits both append-only and in-place-reuse writers, as long as the
inner `seq` is authoritative:

- **Reuse.** When the current manifest was authored by the same signing account,
  the writer MAY edit that comment in place with a higher signed `seq` instead of
  posting a new permlink. The pointer can stay unchanged; readers still verify
  the new signature and entries. v1 parts and v2 shards may still need new
  comments when their content changes.
- **Cleanup.** After a newer manifest is confirmed, the signer MAY delete its own
  superseded comments: older same-period manifests, old v1 parts and shard
  revisions not listed by the current manifest. Do **not** delete other periods;
  they carry the archive keyring and grants. Do not delete comments that have
  replies or votes; Hive will refuse or weaken those deletes. Do not delete the
  current manifest or a current part/shard.
- `delete_comment` is a soft delete. The block history remains; the comment
  disappears from the normal reply list. Missing old bulletins are not an error:
  readers pick the newest valid manifest and verify it.
- The Banksia dashboard exposes a **Delete old bulletin comments** action and
  reuses the current creator-authored manifest. The relay runs the same cleanup
  for its own comments after publishing and on an hourly cycle, and exposes
  `banksia-vault-relay cleanup` for an operator-triggered pass.
- A relay cleanup may delete its own latest comment when a creator-authored
  manifest has a higher inner `seq`; the creator's bulletin is then authoritative.
  A creator cleanup never attempts to delete relay-authored comments.
- Automatic relay cleanup uses a 15-minute age grace so a reader with the
  five-minute bulletin cache can refresh. The manual dashboard action applies no
  grace but skips the pointer target.

### 7.5 Reader key registry

Signed by the reader's posting key. The Banksia beta writes the registry into the
reader's account metadata, because the creator can then fetch active subscribers
in bulk with `get_accounts` instead of scanning every reader's history:

```json
{
  "banksia.io": {
    "reader": {
      "v": 1,
      "devices": {
        "alice": ["p256:base64url-uncompressed-point"]
      },
      "revoked": {
        "alice": ["p256:base64url-uncompressed-old-point"]
      }
    }
  }
}
```

- Only public reader keys appear. The private key never leaves the device.
- The writer merges into the latest `posting_json_metadata`, preserving
  `profile`, `banksia.io.blog` and unknown fields. The write is one
  `account_update2` with posting authority and no payment.
- Keys are deduplicated and capped at eight per creator; the revoked list is
  capped at 32, newest first.
- Removing a key writes it to `revoked` as well as removing it from `devices`.
  Issuers MUST exclude a revoked key even when it is the payment memo key; a
  removal that only deletes the registry entry would leave the payment key
  active. Re-adding a key clears its revocation. An already-issued grant remains
  valid until its signed expiry.
- The creator dashboard reads all active subscriber accounts with batched
  `get_accounts` calls and wraps every active registered key for the current
  subscription period.
- Discovery is O(subscribers / 1,000) RPCs. There is deliberately no per-reader
  history scan.

The reserved `custom_json` shape remains available for indexers, relays and other
frontends. Its id is `banksia.vault.reader_key`, it is signed by the reader's
posting key, and it uses the same `{ v, blog, keys:[{ key, label, created }],
revoked }` shape. The base Banksia dashboard does not need a global custom_json
index because it uses the account-metadata directory above. See
[`vault-device-authorization.md`](vault-device-authorization.md).

### 7.6 Delegation certificate

Optional relay extension. The certificate is published in
`posting_json_metadata["banksia.io"].blog.vault.relay` and referenced by relay
bulletins. It is signed with the creator's posting key. The relay is a dedicated
Hive account; `delegate` is that account's Hive **posting public key**, not a
P-256 key. The relay never receives the creator's posting/active key and never
moves funds.

```json
{
  "v": 1,
  "id": "banksia.vault.delegate",
  "blog": "alice",
  "delegate_account": "alice-relay",
  "delegate": "STM...",
  "scope": ["grant", "bulletin"],
  "notBefore": "2026-11-27T00:00:00Z",
  "notAfter": "2027-02-25T00:00:00Z",
  "nonce": "128-bit-random-base64url",
  "sig": "posting-key-signature"
}
```

- `v` is exactly `1` and `id` is exactly `banksia.vault.delegate`.
- `blog` and `delegate_account` are valid Hive accounts and MUST differ.
- `delegate` is the relay account's `STM...` posting public key.
- `scope` MUST include both `grant` and `bulletin` for relay issuance.
- `notBefore`/`notAfter` are required ISO timestamps. The Banksia dashboard
  issues a **365-day** window by default; a shorter window (for example 90 days)
  is valid and reduces the blast radius of a leaked relay key. The certificate is
  revocable at any time by rewriting `blog.vault` without `relay`.
- `nonce` is 16-128 URL-safe base64url characters; `sig` is the 130-character
  recoverable posting signature.
- The exact signed fields are the certificate without `sig`. Timestamps and
  account strings MUST NOT be re-normalised before verifying or hashing; the
  same bytes the creator signed are the ones the reader checks.

Verification:

1. Check the structural fields, `v`/`id`, blog, delegate account, posting key,
   scope, nonce and time window.
2. Verify `sig` against one of the creator's current posting keys.
3. Signature payload:
   `banksia.vault.delegation.v1|<canonicalJson(cert without sig)>`.
4. Compute
   `certHash = "sha256:" + lowercaseHex(SHA-256(canonicalJson(cert without sig)))`.
5. If verifying a relay bulletin, require its `delegation.certHash`,
   `delegate_account` and `delegate` to equal the current certificate.
6. Confirm the relay account's current posting authority still contains
   `delegate`; a rotated relay key invalidates the certificate.
7. Verify the bulletin signature with exactly `delegate`, not merely any current
   relay posting key.

A new blog-metadata write without `relay` revokes the certificate immediately.
The relay MUST re-check the current certificate before every issuance; readers
MUST verify it before using a delegated bulletin. A missing, expired,
not-yet-valid, wrong-blog, wrong-scope or wrong-key certificate leaves the normal
paywall/self-signed path.

The encrypted period bundle and the managed portal contract are specified in
[`vault-relay.md`](vault-relay.md). Both the website and the relay validate the
bundle plaintext (`period`/`ringKid` as `YYYY-MM`, 32-byte content/ring keys,
optional non-empty `ringId`, optional `periodRings` per key set, and an optional
`tierKeys` map whose named tiers match the creator vault's `tierKeys`) before
sealing or importing it. `periodRings[period] = { ringKey, ringId }` lets a
bundle carry the pre-issued next period: the relay selects the current UTC
month when a key and ring exist for it (from `periodRings` or the top-level
`ringKid`), otherwise falls back to the bundle `period`, and seals only
keyring entries with `kid <= active period`. A relay seals the member keyring
as `keyring` and every named tier as `tierKeyrings`, using the same tier AAD as
§9.3, then issues grants for its configured product tier. A missing tier key
set fails closed. Bundles are encrypted to the relay's published P-256
`bundle_key` with `banksia.vault.relay@2` (ephemeral ECDH + HKDF-SHA256 +
AES-256-GCM, AAD binding blog/relay/ephemeral key), with
`banksia.vault.relay@1` retained for legacy relays. The relay repository
recommends a 90-day certificate; the dashboard issues 365 days by default
because the certificate is revocable in one click and renewal is automatic.
Either window verifies.

### 7.7 Membership product post — HOM + Banksia extension

The product is a normal top-level Hive post with Hive Open Market metadata, so
the existing shop and `/pay` flow can discover it. The product post is the
**only** source of truth for amount, recipient, currency and recurrence.

```json
{
  "content_type": "product",
  "version": 0.1,
  "currency": "HIVE:HBD",
  "price": 5,
  "subscription": 1,
  "subscription_recurrence": 730,
  "status": 1,
  "tags": ["membership", "vault"],
  "banksia_vault_product": {
    "v": 1,
    "plan": "patron",
    "tier": "patron",
    "inherits": ["member"],
    "container": "banksia-vault",
    "archive": "all",
    "title": "Notes from the garden",
    "description": "Weekly essays, field notes and the full archive.",
    "benefits": ["Weekly essays", "Full archive"],
    "executions": 12
  }
}
```

- `price` is an HBD number with the product's currency; `currency` MUST be
  `HIVE:HBD`.
- `subscription` MUST be truthy and `subscription_recurrence` MUST be an integer
  ≥ 24 hours. v1 uses 730 hours for a monthly plan; daily/test plans use 24.
- `status`: `1` active, `2` inactive, `3` out of stock. Only `1` is purchasable.
- `banksia_vault_product` is optional for ordinary HOM products tagged
  `membership` or `vault`; readers then default `plan=member`, `tier=plan`,
  `container=banksia-vault`, `archive=all`, `executions=12`.
- `tier` is the entitlement tier bound into every grant header. It defaults to
  the plan id. A v1 premium post's `banksia_vault.tier` must match; a v2 post
  has one tier per section.
- `inherits` is an optional array of lower tier ids this purchase unlocks. An
  issuer SHOULD grant the purchased tier plus every inherited tier, so a higher
  level can read lower-tier sections. The relay treats each product's list as
  authoritative and fails closed if a required tier key set is missing.
- The post title and body are human copy. Banksia writes the
  `productTitle`/`productDescription`/`benefits` into the body as Markdown and
  the extension; other frontends SHOULD render the post title/body and MAY use
  the extension for structured display.
- The hidden container is a reply under the product. Its `json_metadata` is:

```json
{ "app": "banksia.io", "format": "markdown", "tags": ["membership"],
  "banksia_vault_container": true }
```

It is excluded from archives/feeds/search by the flag. Being a reply, it does
not consume Hive's five-minute root-post slot. Bulletin comments are replies
under the container.

---

## 8. Off-chain envelopes

### 8.1 Creator vault store

Stored under `localStorage["banksia_vault_creator_<account>"]`, encrypted only.

```json
{
  "v": 1,
  "account": "alice",
  "alg": "PBKDF2-SHA256-A256GCM",
  "comp": "gzip",
  "kdf": {
    "name": "PBKDF2",
    "hash": "SHA-256",
    "iterations": 310000,
    "salt": "base64url-16-bytes"
  },
  "iv": "base64url-12-bytes",
  "ct": "base64url-ciphertext"
}
```

Plaintext:

```json
{
  "v": 1,
  "account": "alice",
  "createdAt": "2026-11-15T10:00:00.000Z",
  "kid": "2026-11",
  "keyring": { "2026-11": "base64url-32-byte-content-key" },
  "ringKey": "base64url-32-byte-ring-key",
  "ringKid": "2026-11",
  "ringId": "base64url-32-byte-random-id",
  "periodRings": {
    "2026-11": { "ringKey": "base64url-32-byte-ring-key", "ringId": "base64url-32-byte-random-id" },
    "2026-12": { "ringKey": "base64url-32-byte-next-ring-key", "ringId": "base64url-32-byte-next-random-id" }
  }
}

- KDF: PBKDF2-SHA256, 310,000 iterations, 256-bit AES-GCM key.
- The store path generates a 16-byte salt on creation, then MAY reuse the stored
  salt for subsequent saves so the non-extractable derived key can be cached
  (the Banksia cache is five minutes and is cleared when the vault locks). The
  IV is always fresh. Exports and relay bundles use a fresh salt.
- `comp` is optional; `"gzip"` means the decrypted bytes are gzip and must be
  decompressed with a bounded output before JSON parsing. It is written only when
  gzip is strictly smaller.
- AAD: `banksia.vault.store.v1|<account>`.
- The `account` field is part of the envelope because it is needed to recompute
  the AAD at decrypt time. Copying a vault to another account fails closed.
- `ringKid` identifies the active period whose ring key is in `ringKey`.
  `periodRings` is optional/additive and stores per-period ring keys so the
  vault can pre-issue the next period's `K_kid` and `K_ring` without changing
  the active ring. On rollover the active period advances and older rings stay
  available for archive bulletins. Content/ring keyrings sealed into bulletins
  or bundles MUST be filtered to `kid <= active period`.
- `periodRings` entries are validated like the top-level ring (`ringKey`
  32-byte base64url, `ringId` non-empty); `tierKeys[tier]` may carry its own
  `periodRings`. A missing current-period key or ring triggers preparation on
  unlock/publish.
- Optional creator passkey slots protect the passphrase at rest (never the
  vault plaintext): the stored slot holds only public WebAuthn metadata plus
  `wrappedPassphrase` sealed with a non-extractable AES-256-GCM key derived
  from the passkey PRF output (HKDF-SHA256 info
  `banksia.vault.creator.v1|kek`, AAD
  `banksia.vault.creator.v1|<account>|<credentialId>`). The passphrase vault
  remains usable without the passkey; rotating or changing the passphrase
  clears slots.
- Wrong passphrase and tag failure both surface as `VAULT_BAD_PASSPHRASE`.

### 8.2 Creator export

```text
{ "type": "banksia.vault.creator@1", "vault": { /* 8.1 envelope */ } }
```

The passphrase is never included. Import accepts the object or its JSON text.

### 8.2.1 Encrypted account backup

The dashboard can store the same passphrase-encrypted creator vault envelope in
Hive account metadata under
`posting_json_metadata["banksia.io"].vault.backup.blogs.<blog>`:

```json
{
  "v": 1,
  "type": "banksia.vault.backup@1",
  "blog": "alice",
  "period": "2026-12",
  "ringKid": "2026-12",
  "ringId": "base64url-32-byte-random-id",
  "preissuedPeriod": "2027-01",
  "updatedAt": "2026-12-15T10:00:00.000Z",
  "envelope": { "/* §8.1 envelope for the blog account */": "" }
}
```

- The envelope is encrypted on the device; only the non-secret summary fields
  are plaintext. Restoring requires the vault passphrase.
- Merging a backup preserves unrelated account metadata and other blogs'
  backups. The app refuses to merge two vaults whose same-period keyring
  entries or ring keys diverge; metadata-only merges save the encrypted record.
- Backups are optional and idempotent; a backup matching the local vault is not
  rewritten.

### 8.3 Reader recovery

```json
{
  "v": 1,
  "type": "banksia.vault.recovery@1",
  "alg": "PBKDF2-SHA256-A256GCM",
  "comp": "gzip",
  "kdf": { "name": "PBKDF2", "hash": "SHA-256", "iterations": 310000, "salt": "base64url" },
  "iv": "base64url",
  "ct": "base64url"
}
```

Plaintext: `{ account, blog, privateJwk, publicKeyB64 }`.

- AAD: `banksia.vault.recovery.v1` (constant; the account is inside the
  ciphertext, so it cannot be used as AAD without a circular dependency).
- The file is as sensitive as the reader private key. Import re-derives the
  keypair; it does not need a Hive account.

---

## 9. Cryptographic constructions

All operations use `globalThis.crypto.subtle` (P-256 ECDH, HKDF-SHA256,
AES-256-GCM, PBKDF2-SHA256, SHA-256). No other library is required.

### 9.1 Reader keys and thumbprint

```text
keypair         = ECDH P-256
digest          = SHA-256(0x04 || x || y)[0..8]        // 8 bytes, 64 bits
rktHex          = lowercase_hex(digest)               // 16 characters
rktB64u         = base64url(digest)                   // 11 characters
publicKeyB64    = "p256:" || base64url(0x04 || x || y)
```

Both `rkt` forms identify the same 8-byte thumbprint. v1 bulletins and payment
memos use `rktHex` (16 lowercase hex). v2 shard tuples use `rktB64u` (11
base64url characters) to save five bytes per entry. A reader MUST compare the
decoded bytes, not the string, and MUST NOT match a hex `rkt` against a
base64url tuple without converting. It is a stable, non-secret identifier; it is
not anonymity: the payment memo carries the same public key beside the payer
account.

### 9.2 Ring key wrap

Given the raw ring key `K_ring` (32 bytes), a reader public key, and the grant
header `H = { blog, rkt, period, tier, expires }`:

```text
eph             = ephemeral P-256 keypair
epk             = raw uncompressed public point (65 bytes)
shared          = ECDH(eph.private, reader.public)
salt            = epk || reader.public.raw || UTF8("banksia.vault.wrap.v1")
info            = UTF8(canonicalJson(H))
KEK             = HKDF-SHA256(shared, salt, info) -> 256-bit AES-GCM key
iv              = random 12 bytes
AAD             = UTF8(canonicalJson(H))
ct              = AES-256-GCM(KEK, iv, AAD, K_ring)
entry           = { alg: "P256-HKDF-SHA256-A256GCM", epk, iv, ct,
                    tier, expires }
```

The grant header has exactly five keys: `blog`, `rkt`, `period`, `tier`,
`expires`. The same object is both the HKDF `info` and the AES-GCM AAD, so a
reader cannot move a wrapped key to another blog, period, tier or expiry.

**Unwrap** reverses the ECDH: the reader private key is combined with `epk`. The
salt still needs the reader's **own** public key, which the reader knows. For a
non-extractable private key the caller MUST pass the public key (or a
`{ privateKey, publicKey }` pair); the implementation cannot export it from a
non-extractable key. The Banksia API accepts the public key as an optional fourth
argument to `unwrapRingKey`.

**Extractable keys.** The current Banksia reader stores an **extractable** P-256
private `CryptoKey` in IndexedDB so the reader can export a passphrase-wrapped
recovery file. The key is therefore readable by any script running on the same origin
while the page is open. The recovery export is the deliberate trade-off; see
`docs/SECURITY.md`. A reader implementation MAY use non-extractable keys if it
provides a different recovery path; it MUST then pass the public key alongside
the private key at unwrap time.

### 9.3 Keyring seal

```text
plaintext = UTF8(canonicalJson(keyring))
encoded   = gzip(plaintext) when strictly smaller, else plaintext
AAD       = UTF8("banksia.vault.keyring.v1|" || blog || "|" || period)
            // named tier:
            UTF8("banksia.vault.keyring.v1|" || blog || "|" || period || "|" || tier)
iv        = random 12 bytes
blob      = AES-256-GCM(K_ring, iv, AAD, encoded)
sealed    = { alg: "A256GCM", comp?: "gzip", iv, ct }
```

The keyring is `{ "<kid>": "<base64url 32-byte key>" }`. It is sealed once per
bulletin. The plaintext must decode to a JSON object. `member` keeps the
two-field AAD; a named tier appends its id so a sealed tier keyring cannot be
moved under another tier or under the member slot. A bulletin with
`tierKeyrings` MUST use the matching tier keyring; if the map is present but the
entry's tier is missing, the reader fails closed. When `comp` is `"gzip"`,
the decrypted blob is gzip and MUST be decompressed with a bounded output before
JSON parsing. `comp` is only written when gzip is strictly smaller.

### 9.4 Payload encryption

```text
AAD       = UTF8("banksia.vault.content.v1|" || blog || "|" || permlink || "|" || kid || "|" || mode)
plaintext = UTF8(content)
encoded   = gzip(plaintext) when strictly smaller, else plaintext
iv        = random 12 bytes
ct        = AES-256-GCM(K_kid, iv, AAD, encoded)
payload   = { alg: "A256GCM", comp?: "gzip", iv, ct, bytes, cbytes?, hash }
bytes     = UTF-8 byte length of the uncompressed plaintext
cbytes    = compressed byte length, present only with comp
hash      = "sha256:" || hex(SHA-256(uncompressed plaintext))
```

Decryption MUST:

1. Check `alg` if present (`A256GCM`).
2. Recompute the AAD from the same header fields.
3. Verify the AES-GCM tag (fail closed, no partial plaintext).
4. If `comp` is `"gzip"`, decompress with a bounded output (default 1 MiB);
   reject unknown `comp` values. `cbytes` is only valid with `comp`; when it is
   present, compare it with the decrypted compressed length before decompressing.
5. Decode UTF-8 strictly.
6. Compare `bytes` (when present) with the decompressed UTF-8 length.
7. Recompute SHA-256 over the uncompressed text and compare with `hash`;
   mismatch is `VAULT_HASH`.

### 9.5 Multi-part companion payloads

For payloads above the inline budget, split the plaintext on **UTF-8 code-point
boundaries** (never inside a multi-byte sequence or a surrogate pair) and encrypt
each part with the same `K_kid` and the **same base content AAD**. Each part adds:

```json
{ "alg": "A256GCM", "comp": "gzip", "iv": "...", "ct": "...", "bytes": 1234,
  "cbytes": 456, "hash": "sha256:...", "part": 1, "parts": 3 }
```

Each part's `bytes` and `hash` describe **that part's uncompressed text**, not
the assembled post. The post metadata replaces `ct`/`iv` with
`parts: ["<post>-vault-1", ...]` (see §7.2). Each companion comment is a reply to
the post and carries the part object under
`json_metadata.banksia_vault_payload`; the comment body is empty. Readers MUST
decrypt each part, verify each part hash and byte count, reject duplicate or
out-of-range `part` values, concatenate in `part` order, and verify the
post-level `bytes` and `hash` (both `sha256:<hex>` and base64url forms) against
the complete plaintext. A missing, malformed or duplicate part keeps the reader
locked; partial plaintext is never rendered.

The composer measures the **compressed** ciphertext to choose the transport.
Small payloads stay inline up to the 40,000-character ciphertext budget. Larger
payloads are split on UTF-8 code-point boundaries, start at 80,000 plaintext
bytes per part, and are halved again until each part's ciphertext is at most
60,000 characters. A post is capped at 500,000 plaintext bytes and 32 parts.
Readers cap decompression at 1 MiB per part and 1 MiB for the assembled text.

### 9.5.1 Compression policy

Compression is applied **before** encryption, because ciphertext cannot be
compressed by HTTP or CDN transport. It is additive and uses the existing
`v: 1` / `alg: "A256GCM"` values:

- `comp` is optional. Its only recognised value is `"gzip"`. A reader MUST reject
  any other value rather than guessing.
- `comp` is written only when gzip is strictly smaller than the plaintext. Tiny
  or incompressible payloads remain byte-for-byte compatible with v1.
- `bytes` and `hash` always cover the uncompressed text. Edit detection,
  integrity checks and the `parts` contract are unchanged.
- Decompression MUST be bounded and MUST fail closed on malformed or oversized
  output. Never render partial plaintext.
- A v1 reader that does not know `comp` will decrypt compressed bytes and then
  fail the UTF-8 or hash check. It cannot accidentally render an empty or
  truncated post. Deploy readers before publishing compressed content.
- Compression changes capacity, not the security boundary. With the
  40,000-character inline ciphertext cap, a gzip ratio above roughly **2.19×**
  carries more text than a 65,535-byte plain post body in one transaction;
  typical Markdown/HTML prose compresses 3–4×. Incompressible content carries
  less and may need companion comments. A creator post is capped at 500,000
  plaintext bytes across at most 32 parts.
- Gzip output is implementation-dependent (zlib version, level and window), so
  the protocol does not define a fixed compressed ciphertext vector. Interop
  tests assert the `comp`/`cbytes` fields, the uncompressed `bytes`/`hash`, and a
  successful round-trip, not the exact gzip bytes.

### 9.6 Signatures

The grant/bulletin signer is a Hive posting key (or a delegated relay key). The
Banksia implementation keeps signing behind an adapter:

```js
{ sign: async (text) => signatureString }
{ verify: async (text, signature, publicKey?) => boolean }
```

Signature payloads:

```text
bulletin v1: banksia.vault.bulletin.v1|canonicalJson(bulletin with keyringHash, no sig)
bulletin v2: banksia.vault.bulletin.v2|canonicalJson(bulletin with keyringHash, no sig)
grant:       banksia.vault.grant.v1|canonicalJson(grant, no sig)
delegation:  banksia.vault.delegation.v1|canonicalJson(cert, no sig)
```

`signGrant` auto-detects a bulletin by the presence of `keyring` or `entries`;
otherwise it uses the grant prefix. Verification always recomputes the payload.

Hive signing follows `signBufferData` / Keychain `requestSignBuffer`: SHA-256 of
the UTF-8 payload, then a recoverable secp256k1 signature. The existing Banksia
bridge (`src/services/vault/vaultSigning.js`) performs this step and recovers the
posting public key for verification.

### 9.7 Reader key rotation and recovery

A reader key is a P-256 ECDH key pair generated in the browser, stored per
origin (and, in the Banksia beta, per signed-in Hive account), and identified on
chain by its `rkt` thumbprint. A grant entry is bound to that thumbprint. A
Hive posting/active/memo key change does not alter the reader key or the entries
wrapped to it; the device registry lives in account metadata and is not erased
by an authority change.

Rotation is required when the private key is lost or replaced (new browser
profile, cleared storage, lost device, suspected local compromise), or when a
reader explicitly asks for a new device key. It is a two-sided operation:

1. **Generate.** The new device creates a fresh P-256 pair locally. The private
   key never leaves the device.
2. **Register.** With the reader's **posting** authority, write only the public
   key into `posting_json_metadata["banksia.io"].reader.devices[<creator>]`.
   When replacing rather than adding, move the old public key from `devices` to
   `revoked` in the same update (or accept that it counts toward
   `VAULT_DEVICE_MAX_KEYS`).
3. **Reissue.** The creator or relay discovers the registered key, wraps the
   current `K_ring` to it, and publishes the next bulletin. The bulletin is
   cumulative; one new wrap restores the archive because the sealed keyring
   still contains every `K_kid`.
4. **Unlock.** The new device finds its `rkt` entry, verifies the bulletin
   signature and expiry, unwraps `K_ring`, decrypts the keyring and the post.

Failure states are explicit: `wrong-key` when no entry matches the reader's
`rkt`; `VAULT_BAD_KEY` for an invalid/off-curve key; an expired grant; or a
missing grant while the creator is offline. The passphrase-wrapped recovery
file, or another device that still holds the old key, is the fallback when the
creator cannot reissue. If the plan has expired, the creator is offline and no
relay is running, and every copy of the old private key is gone, the old content
is unrecoverable. This is the non-custody trade-off, not a protocol bug.

Implementation rules:

- **Never rotate silently.** A client upgrade, a storage migration or a profile
  edit MUST NOT replace a working reader key. Rotation is an explicit user
  action or a recovery path after the key is already unusable.
- **Create pending, register, wait for the grant, promote.** A client rotation
  is two-step. `createPendingReaderKey` stores the new pair without changing the
  active key; the issuer registers the new public key; the client checks the
  bulletin with `hasGrantForReaderKey`; only then does
  `promotePendingReaderKey` make the new key active. A helper that forgets the
  old key before the new grant exists is unsafe and must not be exposed.
- **Revocation is a metadata edit.** Removing a key MUST add it to
  `reader.revoked[<creator>]` as well as deleting it from `devices`. Issuers MUST
  exclude revoked keys even when they are the payment memo key; deleting the
  registry entry alone leaves the payment key wrapped. Existing grants remain
  valid until their signed expiry, matching §14.
- **Posting-key compromise is future-content access.** The device registry is
  writable with the reader's posting key. Anyone who controls that key can
  register a new reader key and receive future grants. Treat a posting-key
  compromise as a content-access event as well as an account event; rotate the
  Hive keys and clean the device registry.
- **Creator posting-key rotation is a separate event.** A bulletin signed with
  the old creator posting key may fail verification against the new authority.
  Reissue after the creator rotates their posting key; do not bundle that
  rotation with a reader-key change.

Acceptance tests must assert observable behavior: a registered new device
unlocks after the creator issues; the old key stops receiving new wraps; a
device with no matching entry stays behind the paywall; and a Hive authority
change alone does not force a new reader key.

### 9.8 Post-quantum posture and migration

Vault is **not** post-quantum-secure today, and the spec should not imply that
it is. The relevant split is:

| Component | Quantum status | Notes |
| --- | --- | --- |
| `K_kid` / `K_ring` content encryption | AES-256-GCM | Grover gives at most a quadratic speedup; 256-bit keys retain roughly 128-bit security. Keep 256-bit keys. |
| Reader key wrap | P-256 ECDH + HKDF-SHA256 | Shor breaks ECDH. The wrapped `K_ring` is on chain, so a future quantum computer can unwrap recorded bulletins. |
| Bulletin/grant authenticity | secp256k1 ECDSA | Shor breaks ECDSA. An attacker could forge bulletins or grants, but still needs the wrap to decrypt content. |
| Hive account authorities | secp256k1 ECDSA | Network-wide exposure; requires a Hive hardfork, new authority types, wallet support and account migration. Not fixable inside Vault. |

The concrete Vault risk is **harvest now, decrypt later**. The content
ciphertext alone is not enough: the bulletin contains the wrapped `K_ring`, the
ephemeral public key and the reader's public key. An adversary recording those
today can unwrap them after a cryptographically relevant quantum computer
exists. Long-lived archives are the highest-value target.

Migration path:

- Keep `alg` on every wrapped entry and add a v2 algorithm identifier for a
  hybrid KEM, for example `X-Wing-HKDF-SHA256-A256GCM` (X25519 + ML-KEM-768) or
  `ML-KEM-768-HKDF-SHA256-A256GCM`. A hybrid construction keeps the classical
  security property if either component survives.
- Publish the reader's PQ/hybrid public key alongside the P-256 key in the v2
  payment memo and device directory. Feature-detect the KEM; do not sniff the
  user agent.
- As of late 2026, Chrome/Edge 155+ expose ML-KEM and X-Wing in WebCrypto by
  default; Firefox 157 has ML-KEM behind `dom.webcrypto.encapsulation.enabled`;
  Safari has no implementation. A v2 reader therefore needs a feature-detected
  P-256 fallback.
- Old wrapped entries are not retroactively protected. Reissuing a new bulletin
  with hybrid wraps protects the current and future keyring for active readers;
  full remediation of historical content still requires re-encryption and a new
  `K_kid`/`K_ring`, as with any archive key leak.
- A PQ signature added by the app is not a complete fix while Hive authorities
  remain secp256k1: an attacker who can forge the posting key can also rewrite
  the metadata that names the PQ key. Full authenticity requires Hive-level PQ
  authority support. State this honestly in user-facing docs.

Post-quantum wrapping is a phase-3 roadmap item, not a launch blocker. It must
not be described as "longer ECC keys": P-521 does not provide post-quantum
security, and PQ public keys/signatures are a different, larger object family.

---

## 10. Limits and size policy

| Limit | Value | Notes |
| --- | --- | --- |
| Hive comment body | 65,535 bytes | `MAX_BODY_BYTES` |
| Inline ciphertext | 40,000 base64url chars | `INLINE_CIPHERTEXT_MAX` |
| Legacy inline plaintext | 30,000 bytes | `MAX_PLAINTEXT_INLINE`, used only before compression is measured |
| Post plaintext ceiling | 500,000 bytes | `MAX_PLAINTEXT_BYTES` |
| Companion part ciphertext | 60,000 base64url chars | `PART_CIPHERTEXT_MAX` |
| Companion part plaintext start | 80,000 bytes | `CHUNK_PLAINTEXT_BYTES`, split further when compressed output is too large |
| Companion parts per post | 32 | `MAX_PARTS` |
| Decompressed payload | 1 MiB per part and 1 MiB assembled | `MAX_DECOMPRESSED_BYTES` |
| Chunk size | 30,000 bytes default (`chunkVaultPayload`); composer starts at 80,000 | UTF-8 code-point boundaries |
| Ciphertext estimate | `4 * ceil(bytes / 3)` | conservative padded base64url upper bound |
| AES-GCM IV | 12 bytes | fresh per encryption |
| AES-GCM tag | 16 bytes | appended to `ct` |
| PBKDF2 salt | 16 bytes | per envelope |
| PBKDF2 iterations | 310,000 | SHA-256 |
| Blog vault object | 1,200 bytes | `VAULT_MAX_BYTES`, inside the 12 KB blog budget |
| Memo | < 2,048 bytes | Hive limit |
| `custom_json` | 8,192 bytes | Hive limit |
| Paywall title / body | 80 / 240 chars | display only |
| Paywall benefits | ≤ 6, each ≤ 80 chars | display only |
| Product title / description | 80 / 600 chars | plain text, no HTML |
| Product benefits | ≤ 6, each ≤ 80 chars | plain text, no HTML |
| Bulletin entries | 300 per part, 250 warning | v1 only; larger lists use v2 shards |
| Bulletin part | ~60,000 bytes | `BULLETIN_MAX_BYTES` per part |
| v2 shard entries | target ~200, hard cap by 60,000 bytes | dynamic `shardCount` |
| v2 shard count | 8–512 | power of two near `entries / 200` |
| v2 shard | ~60,000 bytes | one comment per changed shard |
| v2 manifest | ~60,000 bytes | shard descriptors `[index, rev, hash]` |

`estimateCiphertextLength(30000)` is exactly `40,000` for the **legacy
uncompressed** estimate. The composer no longer decides from plaintext length:
it compresses the payload and uses the measured ciphertext length. A compressed
payload can stay inline well above 30,000 plaintext bytes; an incompressible one
can need companion comments below that. `chooseVaultTransport` keeps the legacy
plaintext thresholds only as a fallback before compression is measured. The
40,000/60,000 character caps are conservative relative to the 65,535-byte
transaction budget because they leave room for the teaser, JSON metadata and
signature.

---

## 11. Error codes and UI-safe messages

`VaultCryptoError` carries a stable `code` and a safe message. UI code should map
the code to a friendly state and must never display partial plaintext.

| Code | Meaning | Typical UI |
| --- | --- | --- |
| `VAULT_BAD_INPUT` | Malformed object, missing field, bad base64url, invalid mode/timestamp, unknown `comp`, malformed compressed bytes | "Could not read this content" |
| `VAULT_BAD_KEY` | Missing/off-curve reader key, wrong key length, non-extractable export | "Your reader key is not usable" |
| `VAULT_TAG` | AES-GCM authentication failed (wrong key, wrong AAD, tampered ciphertext) | "This content could not be unlocked" |
| `VAULT_HASH` | Decrypted plaintext does not match `hash`, `bytes` or `cbytes` | "This content could not be unlocked" |
| `VAULT_BAD_PASSPHRASE` | Vault/recovery envelope tag failed (wrong passphrase or corruption) | "Wrong passphrase" |
| `VAULT_UNAVAILABLE` | WebCrypto or the required decompression API is unavailable | "This browser cannot unlock Vault" |

Compression failures use the same codes: a missing decompression API is
`VAULT_UNAVAILABLE`; malformed, unknown or oversized compressed data is
`VAULT_BAD_INPUT`. Implementations MAY add a more specific internal code as long
as the reader stays fail-closed and never renders partial plaintext.

`parseBulletin`, `parseVaultMetadata`, `verifyGrant`, `verifyDelegation` and
`isGrantValid` return `null`/`false` instead of throwing for untrusted input.

The reader-facing state codes and the exact copy in
`src/services/vault/vaultUnlock.js` are:

| State | Copy |
| --- | --- |
| `no-key` | Subscribe to read the rest of this post. |
| `payment-pending` / `no-entry` | Payment received — unlocking… |
| `expired` | Your membership ended. Renew to keep reading. |
| `bulletin` | Could not verify your membership. Try again. |
| `offline` | You appear to be offline. Reconnect and try again. |
| `signature` | This grant could not be verified. |
| `tampered` | This content could not be unlocked. |
| `wrong-key` | This reader key cannot unlock this post. Use the device you subscribed with, or restore access. |
| `reader-locked` | Unlock this device key with its passkey to read the full post. |
| `unsupported` | This browser cannot unlock Vault. |
| `no-plan` | The membership plan could not be loaded. Try again later. |
| `unlocked` | Members-only content unlocked. |
| `locked` (default) | This content is for members. |

No state copy includes a key, ciphertext, plaintext, stack trace, reader
account or server detail beyond what the reader already knows.

---

## 12. Read/unlock verification order

1. Parse `json_metadata.banksia_vault`; reject unknown `v`/`alg`/`comp` or a
   malformed `kid`/mode/hash/ciphertext/`cbytes`.
2. Load the reader key for this blog/origin/account. A reader MAY auto-unlock
   only when the visitor is signed in as the key's recorded owner; otherwise
   require an explicit Restore action. A passkey-protected key whose private
   half is not unlocked MAY be unlocked in place from the locked post with a
   fresh passkey tap. A different account on the same origin
   gets its own key and must be granted separately. A new device with no key can
   register its public key in the reader's account metadata and wait for the
   creator to wrap the next bulletin to it.
3. Fetch the newest valid bulletin for `blog` + `period`: read the
   `blog.vault.bulletin` pointer, then scan container replies and pick the
   newest valid candidate by the **inner signed `seq`**, not by the permlink
   suffix. The pointer is a hint and may lag. Old bulletins may have been deleted
   by their signer; a missing old comment is not corruption. A relay-aware reader
   may also consider replies authored by the certified relay account.
4. Verify the bulletin signature with the v1 or v2 prefix. For self-signed
   bulletins, `signer` MUST equal `blog` and `delegation` MUST be null. For a
   relay-authored bulletin, verify the §7.6 certificate and current relay
   authority first, then verify the signature with the named delegate key.
5. For a v2 manifest, compute the reader shard from its `rkt`, fetch only that
   shard, verify the signed content hash, and expand its tuples. For v1, fetch
   the signed parts and merge them.
6. Check `blog`, `period`, `rkt`, `expires` against the reader and the current
   time. Expiry is checked **before** decrypting.
7. Find the entry whose `rkt` matches the reader key thumbprint; unwrap
   `K_ring`.
8. Open the keyring; select `K_kid` for the post's `kid`.
9. Decrypt the payload (or parts), decompress when `comp` is present (bounded),
   verify every part hash/byte count/order and the post-level `bytes` and hash,
   then sanitise the HTML with DOMPurify via the normal renderer.
10. Never cache plaintext or keys in localStorage, the service worker, analytics
   or logs. Keep them in memory only. Clear decrypted state on logout/account
   change.

Failure states: no reader key → paywall; payment sent but no grant → keep
polling while the page is open (fast, then with backoff); expired → renew;
missing bulletin → "could not verify";
invalid signature → "could not be verified"; tag/hash failure → "could not be
unlocked".

---

## 13. Test vectors

These values are asserted by the unit tests in `tests/unit/vault-*.spec.js`.

### 13.1 Canonical JSON

Input:

```js
{ b: 1, a: { d: 'x', c: [true, null, 'é'] }, n: -2 }
```

Output:

```text
{"a":{"c":[true,null,"é"],"d":"x"},"b":1,"n":-2}
```

Rejected: `1.5`, `NaN`, `Infinity`, `undefined`, functions, `BigInt`, cycles,
`Date`, `Map`.

### 13.2 Base64url

```text
bytes:   00 01 02 fd fe ff
encoded: AAEC_f7_
```

`base64UrlDecode("AAEC_f7_")` returns the same six bytes. `"a"` is rejected
(impossible length).

### 13.3 SHA-256

For the UTF-8 string `abc`:

```text
hex:       ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad
base64url: ungWv48Bz-pBQUDeXa4iI7ADYaOWF3qctBD_YfIAFa0
```

### 13.4 AES-256-GCM content vector

This is the exact primitive the payload encryption uses. Key is 32 zero bytes,
IV is 12 zero bytes, AAD is the content AAD for
`blog=alice permlink=vector kid=2026-11 mode=section`.

```text
key:       0000000000000000000000000000000000000000000000000000000000000000
iv:        000000000000000000000000
aad:       banksia.vault.content.v1|alice|vector|2026-11|section
plaintext: Banksia Vault test vector
hash:      sha256:41304b4ecfa77908c0413fd596cb98b24eed61a161f89b2a02e22e7b5ca62b06
ct:        jMYuVj4JCk5RL7C_ztPpfQEUI7xSxV4bo1h1jzJDzDDTbCYbnjfm69w
```

The `ct` is base64url of the 41-byte ciphertext including the 16-byte tag.

### 13.5 Ring-key wrap vector (fixed keys)

This is the exact HKDF + AES-GCM construction in §9.2. Reader and ephemeral
private scalars are public test values, not secrets. Header:

```text
blog=alice period=2026-11 tier=member expires=2026-12-27T12:00:00Z
rkt=2bad0fd610d99eae
```

```text
readerPriv: 1111111111111111111111111111111111111111111111111111111111111111
readerPub:  BAIX5hfwtkQ5KCePlpmeaaI6TywVK99tbN9m5bgCgtTtGUp968uXcS0t2jyoWqh2Wlb0X8dYWZZS8ol8ZTBuV5Q
ephPriv:    2222222222222222222222222222222222222222222222222222222222222222
epk:        BNZak5d8qj0bCBhS_1ennkZfFmBXcwS66tUF3TpIWJzzUBheiVNy32Ih6joTdVfkc_3bZ1XwW9UHw8Uz_OnJEoU
ringKey:    ERERERERERERERERERERERERERERERERERERERERERE (base64url of 32 x 0x11)
iv:         IiIiIiIiIiIiIiIi (base64url of 12 x 0x22)
info:       canonicalJson({blog,rkt,period,tier,expires})
KEK:        2175bf9ca8940c759ee0cf80ad1631ca22897501276279b81eae451b4e3b8db7
ct:         pMbQ1XkUi-FH4VccdS4Wbvr2aIwtSbU6lFwid0o2SNdmCXyafhPQqxFFT7ySCxbD
```

The salt is `epk || readerPub || UTF8("banksia.vault.wrap.v1")`; the AAD and
HKDF `info` are the canonical header. A conforming unwrap with `readerPriv`,
`epk` and the same header returns `ringKey`.

### 13.6 Keyring seal vector

This is the **uncompressed** form (`comp` absent); the fixed keyring is too small
for gzip to help.

```text
ringKey: ERERERERERERERERERERERERERERERERERERERERERE
keyring: {"2026-11":"MzMzMzMzMzMzMzMzMzMzMzMzMzMzMzMzMzMzMzMzMzM"}
AAD:     banksia.vault.keyring.v1|alice|2026-11
iv:      RERERERERERERERE (12 x 0x44)
ct:      t2d6XngOCQbYsqW_ZZA6ltWwgUH1d3KtmimsGXGxZ6ZXGYcSGGOMUf6OlZSgWkFcr6Og9s7Ot8SN_lhcrzWAZpRdmJN_s8Y7Ow
```

### 13.7 Bulletin signature payload vector

```text
keyringHash: sha256:a8c77bbae3ed01d00382382b299c11a535f7af1b7b7df67ea069dd7aa7405717
payload:     banksia.vault.bulletin.v1|{"blog":"alice","claims":[],"delegation":null,"entries":[{"alg":"P256-HKDF-SHA256-A256GCM","ct":"example","epk":"example","expires":"2026-12-27T12:00:00Z","iv":"AAECAwQFBgcICQoL","rkt":"a1b2c3d4e5f6a7b8","tier":"member"}],"issued":"2026-11-27T12:00:00Z","keyring":{"alg":"A256GCM","ct":"example","iv":"AAECAwQFBgcICQoL"},"keyringHash":"sha256:a8c77bbae3ed01d00382382b299c11a535f7af1b7b7df67ea069dd7aa7405717","period":"2026-11","seq":3,"signer":"alice","v":1}
```

The full canonical text is reproducible from the object in §7.4. Signatures are
non-deterministic for ECDSA; verify by recovering the posting key, not by
comparing signature bytes.

### 13.8 Structural vectors

Reader thumbprint (property asserted, not a fixed key): 16 lowercase hex
characters, identical for `CryptoKey` and `p256:` string inputs, different for a
different key.

Wrapped ring key (`wrapRingKey`): `alg === "P256-HKDF-SHA256-A256GCM"`, `epk`
decodes to 65 bytes starting `0x04`, `iv` decodes to 12 bytes. Wrapping uses a
fresh ephemeral key and IV, so the ciphertext is intentionally non-deterministic.

Payload: `bytes = UTF-8 length`, `hash = sha256:<hex>`, `iv` = 12 bytes. The same
plaintext encrypted twice has different `iv` and `ct`. A one-bit flip in `ct`,
the wrong key, or a changed blog/permlink/kid/mode all raise `VAULT_TAG`.

Keyring: seal/open with `blog=alice period=2026-11` round-trips; a tampered `ct`,
wrong ring key or wrong `period` raises `VAULT_TAG`.

Grant header: exactly `blog`, `rkt`, `period`, `tier`, `expires`. Swapping the
keyring or any entry invalidates the bulletin signature.

### 13.9 Compression vectors

Gzip output is not stable across zlib versions/levels, so these are structural
assertions rather than fixed ciphertext bytes:

```text
plaintext:  "A compressible members-only paragraph. " repeated 2,000 times
result:     comp = "gzip"
            cbytes > 0 and cbytes < bytes
            bytes = UTF-8 length of the plaintext
            hash  = SHA-256 of the plaintext
            decryptPayload(payload, K_kid, header) === plaintext

tiny/incompressible plaintext:
            comp is absent; the payload is byte-compatible with v1

unknown comp ("brotli"), bad cbytes, or a gzip expansion above the 1 MiB
reader limit:
            fail closed with VAULT_BAD_INPUT and no plaintext
```

The corresponding tests live in `tests/unit/vault-crypto.spec.js`,
`vault-payload.spec.js`, `vault-envelope.spec.js` and
`relay-portal-compression.spec.js`.

---

## 14. Interop guidance for other Hive frontends

- **Teaser in the public body.** The post body is a normal Hive post. In
  `section` mode it contains the public teaser plus the raw marker; in `post`
  mode the body is the teaser. Render the teaser normally and never cloak.
- **Marker detection.** Look for the raw `<!--banksia:vault-->` in the body
  before Markdown/HTML rendering. Do not rely on it surviving a renderer, and do
  not display the marker text.
- **Ciphertext location.** Read `json_metadata.banksia_vault` (or
  `json_metadata.banksia_vault_payload` on companion comments). Ignore the
  post body when looking for ciphertext.
- **Filter Vault plumbing.** Exclude `content_type: "product"` posts and posts
  with `banksia_vault_container: true` from archives, feeds, sitemaps and
  search. The product is discoverable in the shop; the container exists only to
  hold bulletin replies.
- **Verify before decrypting.** Fetch the bulletin, verify its signature against
  the blog's posting authority **and require `signer === blog`** (unless a
  delegation certificate is implemented and valid), recompute `keyringHash`,
  check `blog`, `period`, `rkt` and `expires`, and only then unwrap. Signature
  and expiry checks happen before any AES-GCM work.
- **Never trust metadata for money.** `banksia_vault.price`, `tier`, `product`
  and `container` are display/interop hints. The HOM product post is the only
  source of truth for recipient, amount, currency and recurrence. The recipient
  is the product's author; show it as `@account` in the payment review.
- **Preserve unknown metadata.** Do not strip `banksia_vault`,
  `banksia_vault_product` or `banksia_vault_bulletin` on edit unless you are the
  Vault client deliberately re-encrypting or disabling the feature.
- **Hash validation.** Accept `sha256:<hex>` and base64url digests. Prefer the
  hex form when writing.
- **Base64url.** No padding on output. Decoders should accept padding but reject
  invalid characters.
- **AES-GCM.** The tag is WebCrypto's default 128-bit tag appended to the
  ciphertext. `ct` therefore includes the tag.
- **Compression.** Handle `comp: "gzip"` with a bounded decompressor, reject an
  unknown `comp`, and verify `bytes`/`hash` over the **uncompressed** text. When
  `cbytes` is present, check it against the decrypted compressed length. A reader
  without a decompressor MUST fail closed rather than render undecoded bytes.
- **Reader key storage.** The Banksia beta stores an **extractable** P-256
  private `CryptoKey` in IndexedDB so recovery export is possible. Unwrapping
  requires the reader's public key alongside the private key. Any XSS on the
  origin can export the key while the page is open; see `docs/SECURITY.md`.
- **Sharded read.** A v2 reader computes the shard index from the thumbprint:
  `firstRktByte % shardCount` for a legacy manifest, or `firstRktUint32 %
  shardCount` when `shardAlg: 2` is present. It fetches only that shard and
  verifies its hash against the signed manifest. It MUST NOT trust a shard that
  is not listed, wrong-author, wrong-period or hash-mismatched. A v1 reader
  fetches every part and fails closed on a missing or extra part.
- **Bulletin lifecycle.** Rank bulletins by the inner signed `seq`, not the
  permlink suffix; a creator may edit the current permlink in place. Superseded
  comments may be soft-deleted by their signer, so a missing old bulletin is
  normal. Re-fetch the pointer/container when the sequence advances; do not
  treat the permlink as the immutable identity of a grant.
- **Multi-device.** A reader MAY register an additional public key in the
  account-metadata directory described in §7.5. The creator wraps the ring key
  to every registered key for an active subscription. This does not transfer the
  private key and does not need a second payment. Recovery import remains the
  fallback for a device that cannot sign a posting operation or for an anonymous
  reader.
- **Cross-origin.** `alice.banksia.io`, `banksia.io` and a custom domain are
  separate origins. Custom-domain blogs stay read-only and deep-link premium
  reads to the apex. Never place the private key in a URL, fragment or referrer.
  A reader key on one origin cannot be seen by another, and a second device is a
  separate key even on the same origin; recovery import is the beta's only
  cross-device path for an existing grant. The recovery file names its blog and
  reader account, so a new device can import it without knowing the blog in
  advance.
- **Relay.** A relay posts from its own Hive account under the creator's
  container, with a certificate signed by the creator's posting key. It needs
  neither the creator's posting key nor funds. The base v1 reader rejects a
  bulletin with a non-null `delegation`; the optional relay-aware path in §7.6
  and [`vault-relay.md`](vault-relay.md) verifies the certificate and accepts a
  delegated bulletin. Relay support is not required by the base reader.
- **Product copy and renewal labels.** Render the product post title/body and,
  when present, `banksia_vault_product.title/description/benefits`. Derive
  renewal wording from `subscription_recurrence`; do not label every plan
  "monthly".
- **Container placement.** The container may be a root post or a reply; the
  pointer in `blog.vault.container` is authoritative. Banksia v1 publishes it as
  a reply under the product to avoid the five-minute root-post interval.
- **Auto-issue.** A self-sovereign client may issue while its dashboard is open
  and unlocked. A relay uses the same signed bulletin format and needs its own
  delegation certificate. The base v1 reader rejects delegated bulletins; a
  relay-aware reader accepts them only after verifying §7.6.
- **SEO.** The teaser is public and crawler-visible. Use
  `isAccessibleForFree: false` and a `hasPart` `WebPageElement` with
  `cssSelector: ".banksia-locked"`. Do not include ciphertext or plaintext in
  RSS, OG or JSON-LD.
- **Revocation.** There is no on-chain delete. Rotating `K_ring` and `K_kid`
  forward is the revocation mechanism; old ciphertext remains readable by anyone
  who already has the old key. Omitting a reader from the next bulletin stops
  future keyrings but does not revoke an unexpired grant they already hold.
- **Privacy.** `rkt` is pseudonymous but correlatable with the public key in the
  payment memo. Do not put personal data in memos beyond the Hive account name.
- **Accessibility.** Render the paywall as a real region with a heading, price,
  benefits, a primary Subscribe action and a secondary Restore action. Announce
  unlock with `aria-live="polite"`; keep the locked plaintext out of the DOM.

---

## 15. Known deviations and reserved extensions

1. **`alg` on a wrapped entry.** The implementation writes
   `alg: "P256-HKDF-SHA256-A256GCM"` (`VAULT_WRAP_ALG`) on `wrapRingKey`
   output, matching the on-chain schema. Unwrapping also accepts `A256GCM` for
   leniency. §3.7 of the build prompt described the result as
   `{ alg: "A256GCM", ... }`; the full-construction name is the better wire
   value and is what the research schema uses.
2. **Reader public key at unwrap.** HKDF salt binds the reader public key. A
   non-extractable private key cannot export it, so callers must pass the public
   key (fourth argument) or a `{ privateKey, publicKey }` pair. This is an
   API-shape detail, not a wire-format change.
3. **Creator envelope `account`.** The envelope carries `account` because the
   AAD is account-bound and decryption needs it. Schemas in the build prompt did
   not list it; it is required for the specified AAD to work.
4. **Month range.** `period` and `kid` now require a real month `01`–`12`; an
   invalid month is rejected.
5. **Cancel matching.** A zero-amount `recurrent_transfer` with the matching
   recipient, recurrence and memo removed a live plan on 2026-11-27
   (`remaining 0`, tx `54f54837…`). The reader cancel button still warns that a
   mismatched memo will not cancel the plan.
6. **Signer binding in the reader.** The normative rule is `signer === blog`
   unless a valid delegation certificate names another signer. The base reader
   enforces that rule and the reply fallback only accepts comments authored by
   the blog account. The optional relay companion verifies
   `banksia.vault.relay@1` and then accepts a bulletin authored and signed by the
   certified relay account. A third party cannot publish a signed,
   higher-sequence bulletin to shadow the creator's grants.
7. **Account-bound reader keys and auto-unlock (client policy).** Banksia keeps
   one reader key per blog and Hive account on an origin, and only auto-unlocks
   when that account is signed in. A second account on the same browser gets a
   fresh key and needs its own verified grant. The wire format does not carry the
   account binding; another frontend MAY choose a different local policy, but
   should avoid exposing a member's content after logout on a shared browser or
   letting a second account inherit the first account's grant.
8. **Auto-issue (client policy).** The self-sovereign dashboard can poll and
   issue while its tab is open. This is not a protocol operation; a relay uses the
   same bulletin format when it exists.
9. **Container placement.** The v1 Banksia client publishes the container as a
   reply under the product to avoid Hive's five-minute root-post interval. The
   protocol only requires `blog.vault.container` to point at the container
   permlink; a root container is also valid.
10. **Bulletin splitting.** A signed manifest plus `vault-<period>-<seq>-<part>`
    comments is implemented when the entry list exceeds 300 or ~60 KB. The
    manifest carries the sealed keyring and signed part hashes; readers merge the
    parts after verification. v2 sharded manifests (`v: 2`, `shardCount`,
    `shards`) are used above the same threshold and keep unchanged shard
    comments, so a new reader publishes one changed shard plus the manifest.
11. **Media.** Text-only. URLs inside encrypted payloads remain public; do not
   promise encrypted media in v1.
12. **Delegation payload prefix.** Delegation certificates use the dedicated
   `banksia.vault.delegation.v1` prefix in this specification. The base reader
   rejects delegated bulletins before verification. The optional relay companion
   (`docs/integrations/vault-relay.md`) adds certificate-gated relay support
   without changing the base path.
13. **History window.** Grant issuance and the reader manager request only the
    Vault operation bitmask (transfer, recurrent_transfer,
    fill_recurrent_transfer, failed_recurrent_transfer), walk up to 10 pages of
    1,000 matching rows (a 400-day window by default) and warn if the cap is hit.
    Votes/comments no longer push payments out of the window. Very high-volume
    transfer accounts still need deeper pagination or a HAF index.
14. **Device registry location.** The beta writes reader device keys to
    `posting_json_metadata["banksia.io"].reader.devices` for bulk `get_accounts`
    discovery. The `custom_json` registry remains reserved for indexers and other
    frontends. The account-metadata write is heavier than `custom_json` but makes
    creator discovery O(subscribers / 1,000) instead of a per-reader history scan.
15. **Compact bulletin fields.** New dashboard bulletins omit `entry.alg` and
    `entry.tier` when they are the v1 defaults, omit empty `claims` and
    `delegation: null`, omit `keyring.alg`, and omit the informational
    `parts[].entries` count. Readers default those fields, so the signed object
    stays verifiable and old bulletins remain readable. Other writers MAY emit
    the long form.
16. **Compression (additive).** Content, keyrings and passphrase envelopes may
    carry `comp: "gzip"`. Content payloads also carry `cbytes` (the compressed
    byte length). `bytes` and `hash` remain over the uncompressed data, so
    existing writers, readers and edit detection keep working. `comp` is only
    written when gzip is strictly smaller; a v1 reader that does not know the
    field fails closed on the UTF-8/hash check. The composer caps a post at
    500,000 plaintext bytes and 32 companion parts, and readers bound
    decompression at 1 MiB per part and 1 MiB assembled. See §9.5.1.
17. **Creator vault salt reuse (client storage).** The at-rest save path
    generates the 16-byte PBKDF2 salt on creation, then reuses the stored salt
    for later saves so the non-extractable derived key can be cached (five
    minutes, cleared on lock). This is a local storage optimisation, not a wire
    change: every envelope still has a fresh 12-byte IV, and exports/relay
    bundles use a fresh salt. A conforming reader or exporter MUST accept any
    valid salt and iterations in the envelope.
18. **Stable-permlink bulletin revisions (manifest implemented).** The dashboard
    and relay reuse their own current manifest permlink and edit it in place with
    a higher inner `seq`; the dashboard also skips the pointer write. A writer
    falls back to a new comment only when it does not own the current manifest or
    the comment was deleted. Readers MUST rank by the inner `seq`; the permlink
    suffix is only a hint after an edit. A full stable shard-permlink mode
    (stable `vault-<period>-s<index>` comments with a signed `rev`) remains
    reserved. The serialized payload bytes are unchanged by an edit; the saving
    is the avoided comment object and pointer write, plus less chain state.
19. **Bulletin cleanup.** Superseded same-period manifests, parts and shards may
    be soft-deleted by their signer after a newer manifest is confirmed. Old
    periods, the current manifest, current parts/shards, and comments with
    replies or votes are kept. The dashboard exposes a manual action; the relay
    cleans its own comments after publish and hourly. Readers must not treat a
    missing old bulletin as corruption.

---

## 16. Normative JSON Schemas

These schemas are the machine-readable form of §7. `additionalProperties: false`
applies to creator-owned objects where a newer field must not be silently lost;
readers MAY ignore unknown optional fields on remote objects as described in §2,
but MUST reject an unknown `v` or `alg`.

### 16.1 `blog.vault`

```json
{
  "$schema": "https://json-schema.org/draft/2020-12/schema",
  "$id": "https://banksia.io/schemas/vault/blog-vault@1.json",
  "type": "object",
  "additionalProperties": false,
  "required": ["v", "enabled", "product", "container", "price", "recurrence", "executions"],
  "properties": {
    "v": { "const": 1 },
    "enabled": { "type": "boolean" },
    "product": { "type": "string", "pattern": "^(?:[a-z][a-z0-9.-]{2,15}/[a-z0-9][a-z0-9._-]{0,255})?$" },
    "container": { "type": "string", "pattern": "^[a-z0-9][a-z0-9._-]{0,255}$" },
    "bulletin": {
      "type": "object", "additionalProperties": false,
      "required": ["author", "permlink"],
      "properties": {
        "author": { "type": "string", "pattern": "^(?:[a-z][a-z0-9.-]{2,15})?$" },
        "permlink": { "type": "string", "pattern": "^(?:vault-\\d{4}-(?:0[1-9]|1[0-2])-\\d+)?$" }
      }
    },
    "price": { "type": "string", "pattern": "^\\d+\\.\\d{3} HBD$" },
    "period": { "const": "month" },
    "recurrence": { "type": "integer", "minimum": 24, "maximum": 8760 },
    "executions": { "type": "integer", "minimum": 2, "maximum": 120 },
    "tier": { "type": "string", "pattern": "^[a-z][a-z0-9_-]{0,31}$" },
    "archive": { "enum": ["all", "current"] },
    "watermark": { "type": "boolean" },
    "relay": { "type": ["object", "null"], "description": "Optional §7.6 delegation certificate." },
    "productTitle": { "type": "string", "maxLength": 80 },
    "productDescription": { "type": "string", "maxLength": 600 },
    "benefits": { "type": "array", "maxItems": 6, "items": { "type": "string", "maxLength": 80 } },
    "updatedAt": { "type": "string", "format": "date-time" }
  },
  "allOf": [
    { "if": { "properties": { "enabled": { "const": true } } },
      "then": { "properties": { "product": { "minLength": 1 } } } }
  ]
}
```

`price` and `period` are display hints; `recurrence`/`executions` are copied into
the product so a creator can publish a daily or weekly plan. The product post
remains normative for payment.

### 16.2 `banksia_vault` post metadata

```json
{
  "$schema": "https://json-schema.org/draft/2020-12/schema",
  "$id": "https://banksia.io/schemas/vault/post-vault@1.json",
  "type": "object",
  "additionalProperties": false,
  "required": ["v", "mode", "alg", "kid", "hash", "bytes", "tier"],
  "properties": {
    "v": { "const": 1 },
    "mode": { "enum": ["section", "post"] },
    "alg": { "const": "A256GCM" },
    "kid": { "type": "string", "pattern": "^\\d{4}-(?:0[1-9]|1[0-2])$" },
    "iv": { "type": "string" },
    "ct": { "type": "string" },
    "comp": { "const": "gzip" },
    "cbytes": { "type": "integer", "minimum": 0 },
    "parts": { "type": "array", "minItems": 1, "maxItems": 32, "items": { "type": "string", "minLength": 1 } },
    "hash": { "type": "string", "pattern": "^(?:sha256:[0-9a-f]{64}|[A-Za-z0-9_-]{43})$" },
    "bytes": { "type": "integer", "minimum": 0 },
    "tier": { "type": "string", "minLength": 1 },
    "price": { "type": "string", "maxLength": 32 },
    "product": { "type": "string", "pattern": "^[a-z][a-z0-9.-]{2,15}/[a-z0-9][a-z0-9._-]{0,255}$" },
    "container": { "type": "string", "maxLength": 256 },
    "paywall": {
      "type": "object", "additionalProperties": false,
      "properties": {
        "title": { "type": "string", "maxLength": 80 },
        "body": { "type": "string", "maxLength": 240 },
        "benefits": { "type": "array", "maxItems": 6, "items": { "type": "string", "maxLength": 80 } }
      }
    }
  },
  "oneOf": [
    { "required": ["iv", "ct"], "not": { "required": ["parts"] } },
    { "required": ["parts"], "not": { "required": ["iv", "ct"] } }
  ],
  "allOf": [
    {
      "if": { "required": ["comp"] },
      "then": { "required": ["cbytes", "iv", "ct"], "not": { "required": ["parts"] } }
    },
    {
      "if": { "required": ["cbytes"] },
      "then": { "required": ["comp"] }
    },
    {
      "if": { "required": ["parts"] },
      "then": { "not": { "anyOf": [{ "required": ["comp"] }, { "required": ["cbytes"] }] } }
    }
  ]
}
```

### 16.3 Payment memo

```json
{
  "$schema": "https://json-schema.org/draft/2020-12/schema",
  "$id": "https://banksia.io/schemas/vault/memo@1.json",
  "type": "object",
  "additionalProperties": true,
  "required": ["product", "quantity", "banksia"],
  "properties": {
    "product": { "type": "string", "pattern": "^[a-z][a-z0-9.-]{2,15}/[a-z0-9][a-z0-9._-]{0,255}$" },
    "quantity": { "const": 1 },
    "banksia": {
      "type": "object", "additionalProperties": false,
      "required": ["v", "plan", "reader_key", "sub"],
      "properties": {
        "v": { "const": 1 },
        "plan": { "type": "string", "pattern": "^[a-z][a-z0-9_-]{0,31}$" },
        "reader_key": { "type": "string", "pattern": "^p256:[A-Za-z0-9_-]{87}$" },
        "sub": { "type": "string", "minLength": 16, "maxLength": 64 },
        "gift_for": {
          "oneOf": [
            { "type": "null" },
            { "type": "string", "pattern": "^[a-z][a-z0-9.-]{2,15}$" }
          ]
        }
      }
    }
  }
}
```

`gift_for: null` and an omitted `gift_for` are equivalent. A non-null value
names the recipient of a gift. Readers still derive entitlement only from
bulletin entries for their own `rkt`, never from the memo. A relay may hold a
gift payment until the recipient registers a reader-device key for the blog,
then issue entries for those device keys.

### 16.4 Bulletin

```json
{
  "$schema": "https://json-schema.org/draft/2020-12/schema",
  "$id": "https://banksia.io/schemas/vault/bulletin@1.json",
  "type": "object",
  "additionalProperties": false,
  "required": ["v", "blog", "period", "seq", "issued", "keyring", "entries", "signer", "sig"],
  "properties": {
    "v": { "const": 1 },
    "blog": { "type": "string", "pattern": "^[a-z][a-z0-9.-]{2,15}$" },
    "period": { "type": "string", "pattern": "^\\d{4}-(?:0[1-9]|1[0-2])$" },
    "seq": { "type": "integer", "minimum": 1 },
    "issued": { "type": "string", "format": "date-time" },
    "ringId": { "type": "string" },
    "keyring": {
      "type": "object", "additionalProperties": false,
      "required": ["iv", "ct"],
      "properties": {
        "alg": { "const": "A256GCM" },
        "comp": { "const": "gzip" },
        "iv": { "type": "string" },
        "ct": { "type": "string" }
      }
    },
    "tierKeyrings": {
      "type": "object",
      "additionalProperties": false,
      "patternProperties": {
        "^[a-z][a-z0-9_-]{0,31}$": {
          "type": "object", "additionalProperties": false,
          "required": ["iv", "ct"],
          "properties": {
            "alg": { "const": "A256GCM" },
            "comp": { "const": "gzip" },
            "iv": { "type": "string" },
            "ct": { "type": "string" }
          }
        }
      }
    },
    "entries": {
      "type": "array", "maxItems": 300,
      "items": {
        "type": "object", "additionalProperties": false,
        "required": ["rkt", "epk", "iv", "ct", "expires"],
        "properties": {
          "rkt": { "type": "string", "pattern": "^[0-9a-f]{16}$" },
          "alg": { "const": "P256-HKDF-SHA256-A256GCM" },
          "epk": { "type": "string" },
          "iv": { "type": "string" },
          "ct": { "type": "string" },
          "tier": { "type": "string", "maxLength": 64 },
          "expires": { "type": "string", "format": "date-time" }
        }
      }
    },
    "parts": {
      "type": "array",
      "items": {
        "type": "object", "additionalProperties": false,
        "required": ["permlink", "hash"],
        "properties": {
          "permlink": { "type": "string", "pattern": "^vault-\\d{4}-(?:0[1-9]|1[0-2])-\\d+-\\d+$" },
          "hash": { "type": "string", "pattern": "^sha256:[0-9a-f]{64}$" },
          "entries": { "type": "integer", "minimum": 0 }
        }
      }
    },
    "claims": { "type": "array" },
    "signer": { "type": "string", "pattern": "^[a-z][a-z0-9.-]{2,15}$" },
    "delegation": { "type": ["object", "null"] },
    "sig": { "type": "string", "minLength": 1 }
  }
}
```

### 16.5 Membership product extension

```json
{
  "$schema": "https://json-schema.org/draft/2020-12/schema",
  "$id": "https://banksia.io/schemas/vault/product@1.json",
  "type": "object",
  "additionalProperties": false,
  "required": ["v", "plan", "container"],
  "properties": {
    "v": { "const": 1 },
    "plan": { "type": "string", "pattern": "^[a-z][a-z0-9_-]{0,31}$" },
    "tier": { "type": "string", "pattern": "^[a-z][a-z0-9_-]{0,31}$" },
    "container": { "type": "string", "maxLength": 256 },
    "archive": { "enum": ["all", "current"] },
    "title": { "type": "string", "maxLength": 80 },
    "description": { "type": "string", "maxLength": 600 },
    "benefits": { "type": "array", "maxItems": 6, "items": { "type": "string", "maxLength": 80 } },
    "executions": { "type": "integer", "minimum": 2, "maximum": 120 }
  }
}
```

### 16.6 Bulletin part

```json
{
  "$schema": "https://json-schema.org/draft/2020-12/schema",
  "$id": "https://banksia.io/schemas/vault/bulletin-part@1.json",
  "type": "object",
  "additionalProperties": false,
  "required": ["v", "blog", "period", "seq", "part", "parts", "entries"],
  "properties": {
    "v": { "const": 1 },
    "blog": { "type": "string", "pattern": "^[a-z][a-z0-9.-]{2,15}$" },
    "period": { "type": "string", "pattern": "^\\d{4}-(?:0[1-9]|1[0-2])$" },
    "seq": { "type": "integer", "minimum": 1 },
    "part": { "type": "integer", "minimum": 1 },
    "parts": { "type": "integer", "minimum": 1 },
    "entries": { "type": "array", "minItems": 1, "items": { "$ref": "#/$defs/entry" } }
  },
  "$defs": {
    "entry": {
      "type": "object", "additionalProperties": false,
      "required": ["rkt", "epk", "iv", "ct", "expires"],
      "properties": {
        "rkt": { "type": "string", "pattern": "^[0-9a-f]{16}$" },
        "alg": { "const": "P256-HKDF-SHA256-A256GCM" },
        "epk": { "type": "string" }, "iv": { "type": "string" }, "ct": { "type": "string" },
        "tier": { "type": "string", "maxLength": 64 },
        "expires": { "type": "string", "format": "date-time" }
      }
    }
  }
}
```

### 16.6.1 v2 shard

```json
{
  "$schema": "https://json-schema.org/draft/2020-12/schema",
  "$id": "https://banksia.io/schemas/vault/shard@2.json",
  "type": "object",
  "additionalProperties": false,
  "required": ["v", "blog", "period", "shard", "rev", "entries"],
  "properties": {
    "v": { "const": 2 },
    "blog": { "type": "string", "pattern": "^[a-z][a-z0-9.-]{2,15}$" },
    "period": { "type": "string", "pattern": "^\\d{4}-(?:0[1-9]|1[0-2])$" },
    "shard": { "type": "integer", "minimum": 0 },
    "rev": { "type": "integer", "minimum": 1 },
    "entries": {
      "type": "array", "minItems": 1,
      "items": {
        "type": "array", "minItems": 5, "maxItems": 6,
        "prefixItems": [
          { "type": "string", "pattern": "^[A-Za-z0-9_-]{11}$" },
          { "type": "string" }, { "type": "string" }, { "type": "string" },
          { "type": "integer", "minimum": 1 },
          { "type": "string", "pattern": "^[a-z][a-z0-9_-]{0,31}$" }
        ]
      }
    }
  }
}
```

### 16.6.2 v2 sharded manifest

```json
{
  "$schema": "https://json-schema.org/draft/2020-12/schema",
  "$id": "https://banksia.io/schemas/vault/bulletin@2.json",
  "type": "object",
  "additionalProperties": false,
  "required": ["v", "blog", "period", "seq", "issued", "keyring", "shardCount", "shards", "signer", "sig"],
  "properties": {
    "v": { "const": 2 },
    "blog": { "type": "string", "pattern": "^[a-z][a-z0-9.-]{2,15}$" },
    "period": { "type": "string", "pattern": "^\\d{4}-(?:0[1-9]|1[0-2])$" },
    "seq": { "type": "integer", "minimum": 1 },
    "issued": { "type": "string", "format": "date-time" },
    "ringId": { "type": "string", "minLength": 1 },
    "keyring": {
      "type": "object", "additionalProperties": false,
      "required": ["iv", "ct"],
      "properties": {
        "alg": { "const": "A256GCM" },
        "comp": { "const": "gzip" },
        "iv": { "type": "string", "minLength": 1 },
        "ct": { "type": "string", "minLength": 1 }
      }
    },
    "shardCount": { "enum": [8, 16, 32, 64, 128, 256, 512] },
    "shardAlg": { "const": 2 },
    "shards": {
      "type": "array", "minItems": 1,
      "items": {
        "type": "array", "minItems": 3, "maxItems": 3,
        "prefixItems": [
          { "type": "integer", "minimum": 0, "maximum": 511 },
          { "type": "integer", "minimum": 1 },
          { "type": "string", "pattern": "^[A-Za-z0-9_-]{43}$" }
        ]
      }
    },
    "signer": { "type": "string", "pattern": "^[a-z][a-z0-9.-]{2,15}$" },
    "delegation": { "type": ["object", "null"] },
    "sig": { "type": "string", "minLength": 1 }
  }
}
```

### 16.7 Reader key registry and delegation

The reader device registry is implemented in account metadata as described in
§7.5 (`posting_json_metadata["banksia.io"].reader.devices["<blog>"]`). The
`custom_json` id `banksia.vault.reader_key` remains reserved for indexers and
other frontends: `v=1`, `blog`, `keys[{key,label,created}]`, `revoked`.

The delegation certificate in §7.6 is normative for the optional
`banksia.vault.relay@1` extension:

```json
{
  "$schema": "https://json-schema.org/draft/2020-12/schema",
  "$id": "https://banksia.io/schemas/vault/relay-delegation@1.json",
  "type": "object",
  "additionalProperties": false,
  "required": ["v", "id", "blog", "delegate_account", "delegate", "scope", "notBefore", "notAfter", "nonce", "sig"],
  "properties": {
    "v": { "const": 1 },
    "id": { "const": "banksia.vault.delegate" },
    "blog": { "type": "string", "pattern": "^[a-z][a-z0-9.-]{2,15}$" },
    "delegate_account": { "type": "string", "pattern": "^[a-z][a-z0-9.-]{2,15}$" },
    "delegate": { "type": "string", "pattern": "^STM[1-9A-HJ-NP-Za-km-z]{40,60}$" },
    "scope": {
      "type": "array", "minItems": 2, "uniqueItems": true,
      "items": { "enum": ["grant", "bulletin"] },
      "allOf": [
        { "contains": { "const": "grant" } },
        { "contains": { "const": "bulletin" } }
      ]
    },
    "notBefore": { "type": "string", "format": "date-time" },
    "notAfter": { "type": "string", "format": "date-time" },
    "nonce": { "type": "string", "pattern": "^[A-Za-z0-9_-]{16,128}$" },
    "sig": { "type": "string", "pattern": "^[0-9a-fA-F]{130}$" }
  }
}
```

Base v1 readers reject a non-null bulletin `delegation`. Relay-aware readers
verify §7.6 before accepting a relay-authored v1 part or v2 sharded bulletin.
The old `p256:` `signer` placeholder is not used by this extension.

---

## 17. Security audit checklist

An independent audit should be able to reproduce every check below from this
document and the on-chain objects.

### 17.1 Confidentiality and cryptography

- [ ] A fresh 32-byte `K_kid` and `K_ring` exist per period; neither is derived
      from a Hive key.
- [ ] Every AES-GCM encryption uses a fresh 12-byte IV; no IV reuse for a key.
- [ ] Content AAD is exactly
      `banksia.vault.content.v1|blog|permlink|kid|mode`; changing any field fails.
- [ ] Keyring AAD is exactly `banksia.vault.keyring.v1|blog|period`.
- [ ] Wrap salt is `epk || readerPub || "banksia.vault.wrap.v1"`; HKDF info and
      AAD are the canonical five-key grant header.
- [ ] A wrapped key moved to another blog/period/tier/expiry fails to unwrap.
- [ ] A ciphertext moved to another post/kid/mode fails the tag.
- [ ] Plaintext hash and byte length are verified after decrypt; a one-bit flip
      fails closed with no partial output.
- [ ] `comp` is only `"gzip"`; `cbytes` matches the decrypted compressed length;
      `bytes` and `hash` cover the uncompressed text; an unknown `comp`, a bad
      `cbytes`, or an expansion above the reader's bound fails closed.
- [ ] Multi-part post payloads verify every part hash, byte count, exact count,
      order and the post-level hash/bytes; missing/duplicate/out-of-range or
      oversized parts fail closed.
- [ ] Multi-part bulletins verify the signed manifest hashes and merge parts in
      order; a missing/tampered part fails closed.
- [ ] Canonical JSON sorts keys, rejects floats/non-finite/cycles/non-plain
      objects, and is identical across implementations.
- [ ] Base64url rejects invalid alphabet/length and never truncates.
- [ ] AES-256-GCM is treated as post-quantum-acceptable under Grover; the
      P-256 ECDH wrap and secp256k1 signatures are documented as
      quantum-vulnerable, and a hybrid-KEM `alg` path is planned or negotiated.
- [ ] Wrapped ring keys on chain are treated as a harvest-now-decrypt-later
      risk; the docs do not claim Vault is post-quantum-secure today.

### 17.2 Entitlement and signatures

- [ ] A bulletin without a valid posting-key signature is rejected.
- [ ] `signer === blog` is enforced for a self-signed v1/v2 bulletin.
- [ ] A base v1 reader rejects `delegation` non-null; a relay-aware reader accepts
      it only after verifying the current §7.6 certificate and relay authority.
- [ ] The reply fallback only accepts a bulletin authored by the blog account, or
      by the certified relay account in a relay-aware reader; a third party cannot
      shadow the creator with a higher-sequence bulletin.
- [ ] A revoked/expired/wrong-scope/wrong-key certificate hides the relay path and
      leaves the normal paywall.
- [ ] `keyringHash` is recomputed from the received keyring; an inbound
      `keyringHash` is ignored.
- [ ] Signature covers keyring hash and every entry; swapping either invalidates.
- [ ] A reused bulletin permlink is ranked by its inner signed `seq`, and a
      reader never prefers a stale copy because its permlink suffix is higher.
- [ ] Cleanup only deletes signer-owned, same-period, non-current comments with
      no replies or votes; old periods and current parts/shards are kept.
- [ ] Expiry is checked before any unwrap/decrypt; an expired grant shows the
      paywall.
- [ ] Payment verification checks recipient, HBD amount, memo product, reader
      key, txid uniqueness and time window; wrong/duplicate payments are rejected.
- [ ] One-time transfers use the 40-day window; recurrent fills require
      `remaining_executions >= 0`.
- [ ] Grant issuance rejects a reader key that is not a valid P-256 point and
      omits revoked readers (`blog.vault.revoked` and any local block list) from
      the next bulletin.
- [ ] Grant issuance omits reader keys in `banksia.io.reader.revoked[<blog>]`,
      including the payment memo key. Removing a device writes the key to
      `revoked`; re-adding it clears the revocation.

### 17.3 Payments and replay

- [ ] Recipient, amount and recurrence come from the HOM product post authored
      by the blog account, never from `blog.vault.price` or URL parameters.
- [ ] The product status must be active; a different product author is rejected.
- [ ] `recurrent_transfer` and `transfer` memos parse as the v1 memo; unknown
      fields do not change entitlement.
- [ ] Duplicate txids cannot produce a second grant.
- [ ] A zero-amount `recurrent_transfer` with the matching recipient, recurrence
      and memo cancels the plan; a mismatched memo does not.
- [ ] HF28 multiple-transfer matching was verified live (tx `54f54837…`); the UI
      still warns on mismatched fields.

### 17.4 Client, storage and rendering

- [ ] No plaintext or private key in `localStorage` (except the passphrase-
      encrypted creator envelope), `sessionStorage`, IndexedDB in plaintext,
      service worker caches, logs or analytics.
- [ ] The creator vault is PBKDF2-SHA256 310k + AES-GCM with AAD
      `banksia.vault.store.v1|<account>`; copying it to another account fails.
- [ ] Reader private keys are `CryptoKey` objects (extractable only if recovery
      export is offered); auto-unlock requires a matching signed-in account.
- [ ] Reader-key rotation is explicit: the new public key is registered, the old
      key is removed or documented as retained, and the creator/relay reissues
      before the reader is told to expect access. A Hive key change alone never
      forces a rotation.
- [ ] A reader who loses the private key sees a recovery path (export/import or
      device registration) and an honest explanation of the creator-offline and
      expired-plan limits.
- [ ] Decrypted HTML is rendered through `Render`/DOMPurify; no raw `v-html`,
      no unsanitised Markdown URLs.
- [ ] Logout/account switch locks plaintext and a logged-out reload does not
      auto-unlock a stored key.
- [ ] CSP is unchanged or stricter; no new origin, script, worker or dependency.
- [ ] Blog hosts/custom domains are read-only; premium reads happen on the apex
      and no private key is placed in a URL/fragment/referrer.
- [ ] Paywall is a semantic region with heading, price, benefits, Subscribe and
      Restore actions; locked plaintext is absent from the DOM; axe is clean at
      1440×900 and 390×844.
- [ ] RSS/OG/JSON-LD contain the teaser only; `isAccessibleForFree:false` and a
      `hasPart` `WebPageElement` with `.banksia-locked` are present.

### 17.5 Residual risks to state explicitly

- A subscriber can share the decrypted text; watermarking and rotation raise the
  bar but do not prevent screenshots or re-sharing.
- A leaked old key decrypts old ciphertext; v1 has no bulk re-encryption tool.
- An extractable reader key can be exported by XSS on the origin.
- Losing or replacing the reader key removes access to old wrapped entries until
  the creator or relay reissues; with no recovery file, an offline creator, or
  an expired plan, the archive is unrecoverable. Hive key changes do not cause
  this; reader-key loss does.
- Harvest-now-decrypt-later: wrapped ring keys are protected by P-256 ECDH. A
  future quantum computer could unwrap bulletins recorded today. AES-256-GCM
  content encryption remains strong; a future hybrid-KEM upgrade does not
  retroactively protect old wrapped entries.
- Text-only: image/video URLs inside a premium payload remain public once known.
- Self-sovereign issuing is manual/auto-while-open; a creator offline cannot
  grant on the base v1 path. The optional `banksia.vault.relay@1` companion is
  the offline path, and it adds a trusted relay account to the threat model.
- On-chain data is permanent; GDPR erasure cannot delete ciphertext or memos.
- Hive history is read in bounded pages; older payments need pagination/HAF.

---

## 18. Frontend implementation checklist

### 18.1 Read path (minimum reader)

1. `get_accounts([blog])` → `posting_json_metadata` → `banksia.io.blog.vault`.
   If `enabled` is false, render normally.
2. `get_content(author, permlink)` → `json_metadata.banksia_vault`. Validate
   with §16.2.
3. Fetch the bulletin:
   - read `blog.vault.bulletin` as a hint via
     `get_content(pointer.author, pointer.permlink)`;
   - also call `get_content_replies(blog, container)` and choose the newest
     valid bulletin whose `blog` matches, from the blog account or (in a
     relay-aware reader) the certified relay account. A stale pointer must not
     hide a newer grant.
4. Verify the signature: canonical payload from §7.4, recover the posting key.
   Require `signer === blog` for a self-signed bulletin. For a relay-authored
   bulletin, verify the §7.6 certificate and current relay authority, then verify
   with the named delegate key.
5. Fetch/lookup the reader key, compute `rkt`, match an entry, check
   `expires > now`, unwrap `K_ring`, open the keyring, select `kid`.
6. Decrypt the payload or parts, decompress when `comp` is present (bounded),
   verify hash/bytes, sanitize, render.
7. Cache only the bulletin and ciphertext in memory/HTTP cache; never plaintext
   or keys in persistent storage.

### 18.2 Write/issuer path

1. Create/passphrase-encrypt the creator vault (`K_kid`, keyring, `K_ring`).
2. Publish the HOM product (`§7.7`) and the hidden container reply.
3. For each verified payment, build the canonical grant header and wrap
   `K_ring`; seal the keyring once (gzip when smaller); sign and publish the
   bulletin. Compress a content payload before encrypting it when gzip makes it
   smaller, and keep `bytes`/`hash` over the uncompressed text.
4. Publish/update `blog.vault.bulletin`. If the current manifest is owned by the
   same signer, edit that permlink with the higher inner `seq` and skip the
   pointer write; otherwise post a new comment and update the pointer.
5. Delete superseded same-period comments authored by the signer after the new
   manifest is confirmed. Keep the current manifest, current parts/shards, other
   periods, and any comment with replies or votes.
6. Rotate `K_ring`/`K_kid` monthly (or on a leak); old keyring entries stay for
   the archive. Never reuse or overwrite an existing `kid`: overwriting the
   current period makes every post encrypted with that key undecryptable.
   Omitting a reader from the next bulletin is the v1 revocation.

### 18.3 RPC and data sources

- `condenser_api.get_accounts` — metadata, posting authority, reputation.
- `condenser_api.get_content` — post, product, bulletin, container.
- `condenser_api.get_content_replies` — container replies / bulletin fallback.
- `condenser_api.get_account_history` — payments. Pass
  `operation_filter_low = 2^2 + 2^49` and
  `operation_filter_high = 2^19 + 2^20` to match `transfer`,
  `recurrent_transfer`, `fill_recurrent_transfer` and
  `failed_recurrent_transfer`; paginate backwards with `from = oldestIndex - 1`.
- `condenser_api.find_recurrent_transfers` — reader plans/cancel verification.
- `bridge.get_account_posts` — blog archive (filter products/containers).
- Use a timeout, retry/failover across nodes, and paginate history; the Banksia
  beta reads at most 1,000 rows per request.

### 18.4 Display rules

- Derive renewal wording from `subscription_recurrence` (`24` = “every day”,
  `730` = “every month”), never hard-code “monthly”.
- Show the product title/description/benefits from the product post/extension.
- Show `@creator` and the amount from the product; label the payment as direct,
  irreversible, no escrow and cancel-anytime.
- Locked content is not in the DOM; unlocked content is announced with
  `aria-live="polite"` and carries a `Licensed to @reader · period` watermark
  when the creator enables it.

### 18.5 Interop test matrix

| Test | Expected |
| --- | --- |
| Public teaser + marker | teaser rendered, marker hidden, no plaintext |
| Valid grant | content unlocks; reload keeps it while signed in |
| Logout + reload | paywall returns; no plaintext |
| Expired grant | paywall + expiry copy |
| Tampered ct/hash/AAD | generic unlock error, no plaintext |
| Foreign bulletin | ignored; creator bulletin still used |
| Wrong price/recipient/memo | payment rejected; no grant |
| Duplicate txid | no second grant |
| Missing/extra part | fail closed |
| Compressed payload | `comp: "gzip"` + `cbytes`; plaintext restored; `bytes`/`hash` over plaintext |
| Unknown `comp` or oversized gzip | fail closed, no plaintext |
| Incompressible/tiny payload | no `comp`; v1-compatible |
| Product republished | new price/copy used for new payments; existing plans keep their amount |

---

## 19. Corrections from independent review

An external review of the first final draft raised three spec defects and several
limitations. All three defects are fixed in this revision:

1. **Bulletin `signer` schema.** §7.4 and §16.4 now use a Hive account name for
   both self-signed and delegated bulletins. The optional relay extension uses a
   dedicated relay account's Hive posting key; a `p256:` delegated signer is not
   implemented. Base v1 readers still require `signer === blog` and reject
   delegated bulletins unless the relay-aware companion verifies §7.6.
2. **Grant-header count.** §9.2 said “exactly six keys” and listed five. The
   header is five keys: `blog`, `rkt`, `period`, `tier`, `expires`.
3. **Delegation prefix.** Delegation certificates use the dedicated
   `banksia.vault.delegation.v1` prefix instead of reusing the grant prefix. Base
   v1 readers reject delegated bulletins before verification; the optional
   relay-aware companion verifies §7.6 before accepting one.

The review's practical limitations are accurate and remain explicit in §17.5:

- the base v1 path requires the creator to be online or have the
  dashboard/auto-issue tab open; the optional `banksia.vault.relay@1` companion
  is the offline alternative;
- one bulletin **part** holds up to 300 entries; larger lists split into a signed
  manifest plus parts, at the cost of more comments/RC;
- history scans use Hive's operation bitmask (transfer, recurrent transfer,
  fills, failures) and are bounded to 10 pages × 1,000 matching rows (400-day
  window); extreme accounts still need deeper pagination/HAF indexing;
- extractable reader keys are an XSS trade-off for recovery export;
- text-only encryption does not protect image/video URLs;
- losing the creator passphrase and export, or clearing a reader's browser
  without a recovery file, loses access.

The **2026-11-29 revision** adds pre-encryption compression (§9.5.1), the
`comp`/`cbytes` schema fields, the measured-compressed transport policy, and the
creator-vault salt-reuse note (§15.17). It also documents in-place bulletin reuse
and soft cleanup (§7.4.2, §15.18–§15.19). These are additive and keep `v: 1`;
readers rank by the inner signed `seq` and tolerate missing superseded comments.

The “Explain like I'm 5” section at §0.1 is a deliberately non-normative
on-ramp; the normative requirements remain in §1–§18.
