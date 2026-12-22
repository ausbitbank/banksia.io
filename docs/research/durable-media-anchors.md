# Durable media and documents with Hive, IPFS and Arweave

Date: 2026-12-20
Status: Research / brainstorm
Scope: Design space for combining Hive's immutable operation log with
content-addressed and permanent storage for media, URLs and documents.
Non-goal: Building a general-purpose CDN, custodial pinning service, or web
crawler inside Banksia.

## TL;DR

- **Hive is the proof and ordering layer, not the file store.** A 64 KiB
  transaction cap and 2 MiB block cap make small commitments appropriate and
  media inappropriate. Hive gives a signed author, a block-ordered timestamp
  and an immutable payload. It does not guarantee that any file is still
  retrievable.
- **IPFS is an addressing and transport layer, not storage.** A CID proves the
  bytes match the identifier when a client verifies them. Availability requires
  pinning, paid storage (Filecoin Pin/Filecoin deals), or another host.
  Unpinned content is garbage-collected. Use CIDv1, raw bytes or CAR files, and
  verify locally rather than trusting a gateway.
- **Arweave is pay-once storage, with gateway and economic assumptions.**
  Bundling (ANS-104) amortises transaction overhead for small files. It fits
  archival masters, WACZ files and documents. Gateways provide retrieval and can
  be unavailable, rate-limited or censor; verify bytes against the manifest.
  The 200-year endowment is a protocol mechanism, not a personal guarantee.
- **The pattern is a three-layer chain of trust:**
  1. content bytes live on one or more stores (Hive image host, IPFS/Filecoin,
     Arweave, local export);
  2. a canonical **manifest** records each entry's SHA-256, byte length, media
     type, mirrors and context;
  3. a tiny Hive `custom_json` anchor stores the manifest hash, a Merkle root
     and/or an inline manifest, plus optional references to a post.
- **Verification fetches from untrusted mirrors and hashes locally.** Never
  mark an archive verified because a gateway returned HTTP 200, because a
  filename matches, or because a resized proxy image looks right. Hash the
  original bytes.
- **Banksia should not replace its media host.** Add an optional "archive
  copy" path after upload. Start with verify-and-anchor, then add storage
  handoffs, then wallet/provider adapters. Avoid server-side custody of keys,
  funds or content.
- **Honesty is part of the product.** Anchoring proves a commitment existed at
  a block and that fetched bytes match it. It does not prove truth, authorship
  beyond key control, legal admissibility, anonymity, or that a web capture is
  complete. Public anchor metadata leaks filenames, labels, sizes and timing.

## 1. What each layer actually guarantees

| Layer | What it gives | What it does not give | Typical failure |
| --- | --- | --- | --- |
| Hive | Signed operation, block order, immutable payload, small text | File availability, truth, anonymity | All API/indexer providers unavailable; key compromised; anchor payload points at dead storage |
| Hive image host | Fast primary display, resizing/proxy | Durability or byte-identical originals | Host changes policy, rewrites or deletes media |
| IPFS | Content addressing (CID), deduplication, retrieval protocol | Persistent storage | Unpinned blocks garbage-collected; gateway slow/offline/serving wrong or transformed bytes |
| Filecoin / Filecoin Pin | Provider storage commitments with cryptographic proofs for CIDs | HTTP replay, free permanence | Payment lapses; retrieval provider unavailable; client still needs to verify |
| Arweave | Pay-once data storage under protocol incentives, bundling | Gateway availability, indexing, no-censorship access, legal truth | Gateway down or filtering; upload/payment fails; economic assumptions change |
| WACZ package | Captured WARC data, per-file hashes, replay indexes, context | Truth of source, capture completeness, server personalisation immunity | Crawler misses JS/auth/geo content; a capture is incomplete or misleading |
| HTTP/CDN | Speed and current availability | Long-term integrity | Link rot, content replacement, domain change |

The useful combination is not "put everything on a blockchain". It is:
**content-addressed or paid storage for bytes, a manifest for structure, and
Hive for an independently timestamped commitment.**

## 2. Three-layer architecture

### Layer 0 — content bytes

Each item has one or more mirrors:

- **Primary fast copy**: existing Hive image host for images (`images.hive.blog`),
  or another normal host. Optimised for rendering, not evidence.
- **Archival master**: original bytes on Arweave, IPFS + Filecoin, or both.
  Never archive a resized/transcoded proxy output as if it were the original.
- **Local export**: downloadable bundle. The simplest resilience layer, and the
  one that works without any provider account.

### Layer 1 — manifest

The manifest is a small canonical JSON document. It is the only thing whose
hash needs to be anchored. An illustrative v0 shape:

```json
{
  "v": 1,
  "kind": "evidence-bundle",
  "createdAt": "2026-12-20T12:00:00Z",
  "author": "alice",
  "source": {
    "type": "hive-post",
    "author": "alice",
    "permlink": "field-notes",
    "revisionBlock": 105000000
  },
  "algorithm": "sha256",
  "entries": [
    {
      "path": "photo-original.jpg",
      "bytes": 2481930,
      "mediaType": "image/jpeg",
      "sha256": "…",
      "cid": "bafk…",
      "arweave": "…",
      "urls": ["https://images.hive.blog/…"]
    }
  ],
  "entriesRoot": "…",
  "notes": "Original upload; public copy resized separately."
}
```

Proposed v0 rules, not a standard yet:

- Canonicalise JSON with RFC 8785 before hashing. Hash the canonical manifest
  bytes with SHA-256 to get `manifestSha256`.
- Each entry hash covers raw bytes. A resized or re-encoded derivative is a
  separate entry with a `derivedFrom` field, never presented as the original.
- `entriesRoot` is a Merkle root over entries: leaf =
  `SHA-256(0x00 || canonical(entry))`, node =
  `SHA-256(0x01 || left || right)`, with an odd last node promoted. This lets a
  small anchor commit to a long list and lets a user prove one file is included.
- `cid` is CIDv1 over the same raw bytes; `arweave` is a data-item or
  transaction id. Both are locators, not proof of integrity on their own.
- Store the manifest on durable storage. For small bundles, also allow an
  inline manifest in the anchor when the encoded payload stays comfortably
  below the Hive transaction limit.

### Layer 2 — Hive anchor

Broadcast a `custom_json` operation signed by the **posting key** (least
privilege; never active/owner):

```json
{
  "required_posting_auths": ["alice"],
  "id": "banksia.anchor",
  "json": "{\"v\":1,\"type\":\"manifest\",\"sha256\":\"…\",\"entriesRoot\":\"…\",\"manifestUris\":[\"ar://…\",\"ipfs://…\"],\"post\":{\"author\":\"alice\",\"permlink\":\"field-notes\"}}"
}
```

In the UI, show the decoded payload before signing. The `json` field is a
JSON-encoded string on chain; the example shows it decoded for readability.
Keep the encoded anchor tiny (roughly 1–4 KiB); do not put manifests or files
directly on chain.

Anchor types worth supporting:

| Type | Payload | Use |
| --- | --- | --- |
| `file` | `sha256`, `alg`, `bytes`, optional `mediaType`, label | Quick single-file commitment; no storage implied |
| `manifest` | `sha256`, `entriesRoot`, `manifestUris`, optional inline entries | Multi-file bundle and media set |
| `wacz` | `sha256`, `bytes`, `sourceUrl`, `capturedAt`, `uris` | Web archive snapshot |
| `receipt` | `sha256` of salted bundle commitment, opaque label | Newsroom "we held these bytes by block N" without publishing anything |

Do not store the canonical pointer only in `comment.json_metadata`: metadata is
replaced on edit and is application data, not an immutable operation. Keep the
canonical anchor in `custom_json`; put a convenience pointer in the post only
for discovery. Anchor discovery needs care: resolving a known transaction id is
easy, but a public feed of all anchors needs HAF, an indexer, or an account
history scan. Do not assume `get_custom_json`-style filtering exists on every
API node.

A new file version is a new hash and a new anchor. Never overwrite an old CID,
Arweave id or anchor. If a post is edited to replace media, the old manifest
still points at the old bytes.

## 3. Storage playbook by content type

| Content | Primary | Durable copies | Important constraints |
| --- | --- | --- | --- |
| Post image | `images.hive.blog` | Original bytes on Arweave and/or IPFS/Filecoin; manifest entry | Hash original upload, not resized proxy; show "preview" vs "verified original" |
| Document / PDF | Download-only link | Arweave bundle + IPFS/Filecoin mirror; manifest | No same-origin active preview; PDF can contain scripts; warn before opening |
| External web page | Live URL | WACZ on Arweave + IPFS/Filecoin; anchor WACZ hash | WACZ proves captured bytes, not that every visitor saw the same page |
| Blog/site archive | Live site | WACZ or static export; manifest; Arweave | Capture completeness varies; replay on isolated origin |
| Sensitive / whistleblower material | Encrypted Vault bundle | Ciphertext on chosen store; anchor ciphertext hash | No plaintext SHA-256 for guessable documents; no salt on chain; no anonymity claim |
| Long video | Existing video host | Filecoin/IPFS or Arweave after cost check | Size dominates cost; don't make archival upload implicit |
| Imported legacy post image | Original URL | Fetch original bytes, hash, archive, anchor | Respect author choice; missing originals are common; record failure as unverified |

### Why not just IPFS?

IPFS is good at: content identity, deduplication, CAR packaging, gateway
retrieval, and bridging to Filecoin. It is bad at: default persistence.
"Pinned" means someone keeps the blocks and pays for that; a pinning provider
can stop, and a browser Helia node is not durable storage. If the CID matters
for years, pair it with Filecoin storage proofs or another paid host and keep
multiple retrieval paths. Verify raw bytes or CAR locally; a gateway is an
untrusted courier.

### Why not just Arweave?

Arweave is good at: pay-once archival, batching small files as ANS-104 data
items, and independent retrieval through multiple gateways. Costs are upfront
and wallet UX is a real barrier for Hive users who have never held AR. It is
also a public, permanent write: illegal, personal, or source-identifying
content cannot be recalled. Check size and privacy before uploading, quote the
live network price in the UI, and never describe "permanent" as an absolute
guarantee. The price endpoint is dynamic: on 2026-12-20,
`https://arweave.net/price/1048576` returned `11158007172` winston, about
0.0112 AR per MiB. Treat that as an example, not a fixed price.

## 4. Verification is the product

The verifier must follow the chain from Hive to bytes without trusting any
storage host:

1. Resolve the Hive anchor operation; check it is included, check
   `required_posting_auths`, and read the payload. Display block number and
   transaction reference.
2. Fetch the manifest from any listed mirror (Arweave, IPFS/Filecoin, HTTP) or
   read it inline. Canonicalise it and compare its SHA-256 with the anchor.
   Reject a manifest that does not match.
3. For each entry, fetch original bytes from mirrors in preference order, with
   a size cap. Compute SHA-256 (and CID if relevant) locally and compare with
   the manifest. Verify `bytes` and media type only after checking content.
4. For WACZ, validate the ZIP structure, `datapackage.json`, each resource hash
   and `datapackage-digest.json` locally before hashing the WACZ file itself
   and comparing it to the anchor. Replay archived pages through an isolated
   viewer/origin, not inside the Banksia app origin.
5. For Arweave, fetch raw data from a gateway and verify against the manifest
   hash. Gateway metadata and transaction ids are not a substitute for hashing
   the bytes.
6. Show one of four states: `verified` (bytes match the anchor), `unverified`
   (anchor exists, bytes missing or mismatched), `anchor-only` (commitment
   exists, no content mirror), or `mirror-missing`. Never show a green badge
   from an HTTP 200 alone.

Large files need streaming or worker-based hashing; `crypto.subtle.digest` on
the main thread requires the whole buffer in memory. Warn before downloading a
large archive just to verify it. Verification should be on demand for detail
and evidence views, not run for every image in a feed.

## 5. Product surfaces in Banksia

### Composer and media upload

Do not delay publishing on archival storage. After the existing image upload
succeeds, offer **Archive this file** with three choices:

1. **Anchor only** — hash locally and broadcast a commitment. No upload, no
   cost beyond Hive resource credits.
2. **Archive copy** — hand off or upload to the user's chosen store, then
   anchor a manifest with the mirror(s).
3. **Skip** — default for normal posts; archives are opt-in evidence work.

Show size, hash, media type and an estimate before any paid upload. Queue
anchors and retry failures; a failed archive must not lose the post.

### Post and detail views

A compact archive strip on media/attachments:

- "Archived · 2 mirrors · verify" with mirror links (Hive host, Arweave,
  IPFS gateway, IPFS subdomain gateway if supported).
- **Download original & verify** computes the hash locally and reports match
  or mismatch, showing exactly which bytes were hashed.
- Thumbnails and proxies are labelled **preview (resized, not verified)**.
  Verification always targets the original entry.
- Missing mirrors degrade to "primary unavailable; archived copy available".
  Mismatch shows a prominent warning and never silently falls back to a
  different file.

### New tools and routes

- **`/verify`** — drop a file or paste a hash/CID/Arweave id/anchor tx id.
  Fetch the anchor and manifest, verify locally, and never upload the file.
- **Archive this link** — import a WACZ produced by Webrecorder/Starling-style
  tooling, verify it locally, store it on the chosen mirror, and anchor its
  hash with source URL, capture time and tool metadata. Do not build a crawler
  in Banksia initially; accept WACZ files or integrate an extension later.
- **Document attachment card** — filename, bytes, media type, SHA-256, mirrors,
  download-and-verify. Raster image preview is safe; PDFs and HTML are
  download-only or opened in a sandboxed viewer on a separate origin.
- **Evidence bundle export** — zip containing `manifest.json`, `anchor.txt`
  with block/tx id and canonical payload, `README.txt` explaining what is and
  is not proven, and optionally the original files. This is the offline copy
  that survives all providers.
- **Newsroom receipt** — hash `SHA-256(salt || bundle-manifest)`, broadcast only
  the commitment with an opaque label, share the salt through the secure
  channel. The UI must state that this is a receipt, not a leak drop, and not
  anonymous.
- **Revision integration** — each post revision may have its own media
  manifest; ignore mutable `json_metadata` pointers when verifying and show the
  anchor transaction alongside the revision.

### Profile IPFS links

Replace the single `https://ipfs.io/ipfs/` assumption in profile and JSON
views with a configurable gateway list and explicit "verify CID locally"
affordance. A gateway choice is a convenience, not a persistence guarantee.

## 6. Storage handoff without custodial keys

Banksia is local-first and has no server-side key custody. Keep it that way:

- **Tier A — manual handoff (start here).** Prepare the file/CAR/WACZ, compute
  hashes, and show copyable commands/links for Kubo, Filecoin Pin, Turbo or
  ArDrive, and Webrecorder tools. The user uploads however they trust, then
  pastes the resulting CID or Arweave id. Banksia verifies what it can fetch
  and anchors the manifest. No provider secret ever enters Banksia.
- **Tier B — user wallet or session-only provider token.** A browser wallet
  (for example an Arweave wallet) or a user-supplied pinning token kept only
  in memory/session, with explicit consent, live quote and no long-lived
  storage. Avoid building a secret vault for third-party tokens. For Filecoin
  Pin, a CLI handoff is more realistic than a browser OAuth flow in the first
  pass.
- **Tier C — optional relay or newsroom-hosted portal.** Reuse the existing
  Vault relay pattern for encrypted bundles: the relay uploads what the user
  already encrypted; Banksia does not become the custodian. If Banksia itself
  ever pins or pays for storage, treat that as a separate product decision
  with cost, abuse, moderation and legal ownership.

A conceptual adapter boundary is deliberately small:

```text
put(bytes, metadata) -> { provider, locator, urls, costEstimate? }
fetchAndVerify(locator, expectedSha256) -> { ok, bytes?, source, reason? }
```

Browser-side IPFS (Helia or a CAR writer) can construct a CAR locally, but a
browser node is still not durable. It is a packaging step, followed by real
pinning or Filecoin storage.

## 7. Costs, operations and failure modes

- **Quote before spend.** Arweave price scales with bytes; query the live price
  and show AR plus a fiat estimate if a price feed exists. Bundling amortises
  per-file overhead; quote the bundle, not each tiny file separately.
- **Ongoing storage is ongoing.** IPFS pinning and Filecoin deals can lapse.
  Record provider receipts in the manifest or local bundle, show renewal
  status when known, and never imply that an unpinned CID is permanent.
- **Deduplicate by hash.** Before uploading, check for an existing anchor or
  local archive with the same SHA-256. Link the existing manifest/anchor
  instead of paying again. A local index can start client-side; a public anchor
  feed is an indexer workstream.
- **Availability is separate from permanence.** Even perfect storage is
  unusable without retrieval. Keep multiple independent mirrors and an offline
  export; show mirror health when checked, not as a permanent claim.
- **Avoid automatic archival of third-party content.** Imported posts and
  hotlinked images may be illegal, private, or copyrighted. Archival actions
  should be user-initiated with a clear warning that public storage is
  effectively irreversible.
- **Do not hide fees or failures.** Show who pays, what happens if payment
  fails, and whether the archive is `anchor-only` or actually mirrored.
- **Version everything.** New content, new hash, new anchor. Old manifests and
  anchors stay valid. Schema changes bump `v`; hash agility is carried in
  `algorithm` so future algorithms do not invalidate old anchors.
- **Finality.** Show the block number and transaction id. For ordinary UI use,
  the inclusion block is enough; for a legal evidence bundle, record the block
  at which the network reached irreversibility and note the Hive finality
  model rather than treating a tentative head as final.

## 8. Privacy, security and moderation boundaries

- **Public metadata leaks.** Filenames, labels, byte sizes, source URLs, and
  upload timing are anchored publicly forever. Sensitive material should use
  opaque labels or a salted commitment. For guessable documents, plain
  SHA-256 enables a confirmation attack: anyone with a candidate copy can hash
  it and match the anchor. Use `SHA-256(salt || bytes)` or hash ciphertext and
  keep the salt/key off chain.
- **Not anonymity.** A Hive account links the anchor to a posting key. Upload
  providers, gateways, and Arweave wallets see IP addresses and payment
  details. Say so plainly in the UI, especially in newsroom contexts.
- **Untrusted content must stay untrusted.** IPFS gateways can serve arbitrary
  HTML; `frame-src` intentionally excludes them. Do not inline archived HTML,
  SVG or PDFs in the Banksia origin. Use download-only handling or a sandboxed
  viewer on a separate origin, with CSP and sandbox attributes, and keep the
  existing security boundary in [SECURITY.md](../SECURITY.md).
- **Gateways are intermediaries.** They can log readers, rate-limit, filter or
  serve transformed bytes. Client-side hash verification catches tampering and
  corruption, not traffic analysis. Prefer direct-with-warning or a proxy
  choice consistent with the existing image proxy privacy model.
- **Moderation and law.** Banksia may not host the bytes, but it links to and
  indexes anchors. Permanent public storage conflicts with takedown, privacy
  and erasure regimes. Keep uploads user-initiated, avoid auto-pinning, provide
  a way to hide reported links in Banksia without pretending the anchor can be
  deleted, and document jurisdiction/abuse limits before launch.
- **False provenance is possible.** Anyone can anchor a hash of anything and
  attach any label. The anchor proves key control and ordering, not that a
  document is authentic or that its claims are true. Verification copy must
  distinguish "bytes match this anchor" from "this is true".
- **Capture is not omniscience.** A WACZ proves what the capture tool recorded;
  logged-in pages, geo-targeting, A/B tests and dynamic scripts may differ.
  Record tool/version/time and treat the capture as evidence of one retrieval,
  not of every user's experience.
- **Provider and economic risk.** Pinning companies change terms or disappear;
  Arweave permanence rests on protocol incentives and assumptions; Filecoin
  storage lasts while deals/proofs are paid. Redundancy plus local export is
  the honest answer, not a single "permanent" sticker.

## 9. Proposed implementation sequence

1. **Verification and anchor-only (small, no new custody).** Local file/text
   hashing, canonical manifest v0, `banksia.anchor` `custom_json` signing
   review, `/verify`, offline evidence bundle export, docs/schema. Optionally
   accept an existing CID/Arweave id and anchor it without uploading.
2. **WACZ and document attachments.** Import/verify WACZ locally, anchor its
   hash, render a snapshot card that links to an isolated replay viewer, and
   add download-only document cards.
3. **Manual handoff workflows.** Guided Archival copy flows with copyable
   commands/links, live Arweave quotes, CAR/WACZ generation, deduplication and
   mirror metadata in manifests. Replace single-gateway IPFS links with a
   gateway selector.
4. **Wallet/provider adapters.** Optional browser-wallet upload or
   session-only provider tokens, consent and cost review, retry queues. Keep
   server custody out unless separately approved.
5. **Capture and newsroom workflows.** Browser extension/Webrecorder
   integration, newsroom receipt tooling, Vault/relay encrypted bundles, and
   an anchor indexer or HAF-backed feed if discovery needs it.

Step 1 is worth doing first because it proves the trust chain and produces a
useful artifact even if no storage provider is ever integrated. Steps 2–3 add
durable content without making Banksia an upload custodian.

## 10. Open questions

- Which default recommendation should the UI make per content type: Arweave,
  IPFS + Filecoin, or anchor-only? A preset with transparent cost is better
  than a nine-way provider chooser.
- How do users pay without custodial handling? Wallet extension, fiat
  on-ramp, newsroom relay account, or CLI handoff only?
- Do we need our own anchor indexer/HAF dependency for a public feed, or is
  transaction-id resolution plus post links enough for v1?
- Should Banksia package CAR/WACZ locally in the browser, and which browser
  hashing/CAR implementation avoids large memory spikes?
- Which encrypted bundle format and key wrapping should integrate with Vault so
  ciphertext can be archived without revealing plaintext hashes or metadata?
- What is the takedown/reporting policy for linked permanent content, and does
  that differ for public archives versus encrypted newsroom material?
- Should replay of archived web content live on a dedicated origin/subdomain?
  That is the clean way to isolate untrusted HTML, but it is separate
  deployment and security work.
- Do we adopt WACZ signing (wacz-auth) when available, and how do we present
  signer identity versus mere capture integrity?
- How do we handle hash agility and, later, post-quantum signatures without
  breaking verification of old anchors?
- What is the retention/verification cadence for mirrors, and who is
  responsible for renewing paid storage when a post's author disappears?

## 11. References

- [Immutability for outside audiences: brainstorm](immutability-audiences-brainstorm.md)
- [Members-only content and encrypted media](members-only-content.md)
- [Encrypted content standard alignment](encrypted-content-standard-alignment.md)
- [Repository security boundaries](../SECURITY.md)
- [WACZ 1.1.1 specification](https://specs.webrecorder.net/wacz/1.1.1/)
- [WACZ signing and verification](https://specs.webrecorder.net/wacz-auth/latest/)
- [Arweave yellow paper](https://yellow-paper.arweave.net/)
- [ar.io: What are bundles? (ANS-104)](https://docs.ar.io/learn/ans-104-bundles/)
- [ar.io gateways](https://docs.ar.io/learn/gateways/)
- [IPFS Kubo CLI reference](https://docs.ipfs.tech/reference/kubo/cli/)
- [Filecoin Pin documentation](https://docs.filecoin.io/store-data/filecoin-pin)
- [CARv1 specification](https://ipld.io/specs/transport/car/carv1/)
- [py-wacz reference implementation](https://github.com/webrecorder/py-wacz)
- [ReplayWeb.page](https://replayweb.page/)
- [CardanoWall sealed whistleblower evidence](https://blog.cardanowall.com/posts/whistleblower-evidence/) and [Label 309](https://label309.org/)
