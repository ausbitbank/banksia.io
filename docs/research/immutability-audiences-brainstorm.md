# Hive immutability for journalists, whistleblowers and the outside web — brainstorm

**Date:** 2026-12-20
**Status:** brainstorm / research — does not authorise implementation
**Scope:** product ideas and prior art around the append-only record Hive already
provides; what Banksia could add to make that record useful, legible and
trustworthy to readers and publishers who do not care about Hive today.
**Non-goals:** token incentives, a "truth score", content hosting, an on-chain
whistleblower drop, or claiming that a blockchain timestamp is legal proof.

---

## TL;DR

Hive's most underused property is not that content is "permanent". It is that
every version of a post is a **signed, ordered, publicly replicated
transaction** with a block number and timestamp. Edits do not erase what was
there; they add a new `comment` operation under the same author and permlink.
Every front-end hides this behind a tiny "Edited" label. That is the opening.

Five signature bets, in order:

1. **Revision Lens** — first-class revision history and word/byte diffs for
   every post and comment, reconstruction verified against the current body,
   plus permanently linkable "as published" versions.
2. **Proof & Citation** — a plain-language provenance panel (signed by which
   authority at which block, confirmed/irreversible) and a no-login local
   verifier so a citation carries its evidence, not just a URL.
3. **Edit Awareness** — corrections logs, optional edit reasons in
   `json_metadata`, edit alerts for saved posts/accounts, revision feeds, and
   honest edit/delete copy ("deleting does not erase history").
4. **Hash Anchors & Media Manifests** — browser-computed SHA-256 for files,
   images and WACZ web archives, committed cheaply with a posting-key
   `custom_json`; optional salted/sealed commitments for sensitive material,
   with no anonymity claims.
5. **Verification Surface & Public Schema** — `/verify`, offline proof bundles,
   stable version URLs, citation metadata and a documented JSON schema that
   newsrooms, archives and researchers can consume without a Hive wallet.

The source-protection rule is blunt: **do not build a leak drop on Hive.**
Hive is public, account-linked and node-observable. The useful source-adjacent
feature is a **newsroom receipt anchor** — the newsroom hashes and commits what
it received after secure delivery — not a channel for sources to publish.

---

## 1. What Hive actually preserves

Hive is a 3-second-block DPoS chain: block interval `3`, max transaction size
64 KiB, max block size 2 MiB, irreversible threshold 75 %, 21 witnesses (17
needed for a hardfork) per the protocol config
([`config.hpp`](https://github.com/openhive-network/hive/blob/master/libraries/protocol/include/hive/protocol/config.hpp)).
Since Hard Fork 26, blocks gain one-block irreversibility once a supermajority
of scheduled block producers vote on them
([Hive about](https://hive.io/about/),
[HF26 explainer](https://inleo.io/@leoglossary/leoglossary-one-block-irreversibility-hive)).
Confirm the exact wording against primary protocol material before using it in
legal or marketing copy.

For content specifically:

- Posts and comments are `comment` operations. Editing broadcasts another
  `comment` with the same `author` and `permlink`; the body is either the full
  new text or a `diff-match-patch` patch. Since HF20 even archived posts can be
  edited. Each edit is a new signed operation in block history.
  ([Hive edit tutorial](https://developers.hive.io/tutorials-javascript/edit_content_patching.html),
  [HiveSQL TxComments](https://docs.hivesql.io/technical-informations/operations/txcomments))
- `title` and `json_metadata` are replaced by the latest operation; `body` may
  be replaced or patched. The chain's *state layer* keeps the latest version;
  the *block log and HAF* keep every operation.
- Deleting broadcasts a `delete_comment` operation. Apps hide the post; the
  original operations remain in archive history. This is an expectation gap
  users should be told about before they hit delete.
- On-chain text is small. A transaction is capped at 64 KiB, so a post body is
  bounded well below that once signatures and metadata are included. Images,
  video, PDFs and web archives cannot live in the post; they need an external
  content store plus an on-chain hash/manifest.
- Every operation is signed by account authorities. Hive accounts can rotate
  posting keys and can use weighted/multi-account authorities, so verifying an
  old signature requires the authority that was in force at that block, not
  today's authority.
- Nothing here is self-authenticating truth. It proves *which key authorised
  which bytes at which position in a witness-signed log*. Truth, legal
  authorship, identity, and source anonymity are separate problems.

### What "immutability" does not mean

| Claim people make | Reality to design around |
| --- | --- |
| "Posts can't be changed" | Current state is mutable; edits replace the latest body. History is what is immutable. |
| "Deleting removes it" | `delete_comment` removes it from app state; historical operations remain in block/HAF archives. |
| "It's anonymous" | Accounts, signatures, amounts and timestamps are public. Broadcasting nodes see network metadata. |
| "It's proof of truth" | It proves a commitment existed and who key-signed it, not that the content is accurate or lawful. |
| "The blockchain stores my files" | Hive stores small text operations. Files need IPFS/Arweave/HTTP plus a hash anchor. |
| "It's legally admissible" | Admissibility depends on jurisdiction and chain-of-custody practice. Pair with WACZ/evidence standards and, where needed, independent timestamps. |
| "It's forever" | Availability depends on archive nodes, clients and external copies. Witness consensus is the root of trust; archival copies still matter. |

---

## 2. Who this is for

| Audience | Job to be done | What earns trust | What turns them off |
| --- | --- | --- | --- |
| Investigative journalists | Cite a source that can't be quietly edited; show a correction history; verify a document existed before a denial | Stable version links, diffs, signature provenance, exportable evidence, honest limits | Wallet prompts, token jargon, "blockchain fixes truth" hype |
| Newsrooms / publishers | Publish corrections transparently, prove receipt dates, give readers verifiable provenance | Org-account signing, correction log, receipt anchors, archive export | Risk of irreversible mistakes; no delete path; unclear liability |
| Researchers / academics | Versioned citations, permanent URLs, dataset/document hashes | Citation formats, block-anchored hashes, reproducibility | Unstable URLs, missing version metadata |
| Archivists / librarians | Preserve web and document evidence with verifiable integrity | WACZ compatibility, manifests, offline verification | Proprietary bundle formats, dependency on Banksia uptime |
| OSINT / accountability orgs | Recover what changed or was removed; verify screenshots/claims | Revision history, tombstones, hash checks, media manifests | Resurrected deleted content as harassment vector |
| Sources / whistleblowers | Prove evidence existed by a date without exposing it | Hash-only commitments, clear "not anonymous" warnings, no plaintext upload | Any suggestion that posting on Hive protects identity |
| General readers | Know whether what they're reading changed, and see proof without crypto | Plain-language "first published / edited / verified" UI, no login | Crypto vocabulary, scary warnings, badge without explanation |

The common denominator is **legibility of change**: readers, journalists and
researchers all want to know what was said first, what changed, who signed it,
and how to check without trusting Banksia.

---

## 3. What is missing today

Across mainstream Hive front-ends, including Banksia:

- `Edited` is a faint label with no history, no diff, no way to link to an
  earlier version.
- No first-class "as published" snapshot or permanent version URL.
- No plain-language signature/authority/irreversibility view.
- No citation metadata or exportable proof/evidence bundle.
- No hash tool for files, media or web archives.
- No correction log or optional edit reason.
- Delete semantics are not explained, and deleted content is either gone from
  the UI or handled inconsistently.
- Edit alerts, revision feeds and revision-aware search do not exist.
- Existing compose flows have drafts and local history, but the texts do not
  tell authors that every edit will remain visible.

Banksia already has the right ingredients: no account needed to read, read-only
blog subdomains, local-first state, no content database to lock in, a central
node/failover API layer, existing offline signer and signature-verification
patterns, and a documented route and workstream culture. The missing layer is
product framing and a reliable history data source.

---

## 4. The five signature bets

### Bet 1 — Revision Lens

Make edit history the default expectation on every post and comment.

- Replace `Edited 2h ago` with `v3 · edited 2h ago · 5 revisions` (or similar).
- Opening it shows a vertical timeline: each version's block number, block
  time, transaction id, and a word/byte diff against the previous version.
- **As published** tab shows the first operation; a banner on an old citation
  says "You are viewing v1 of 4; the current version is v4" with a compare link.
- Optional **edit reason** captured from `json_metadata` (for example
  `banksia.edit_reason`) and shown as the revision label; no protocol change
  needed. Newsrooms get a public corrections log for free.
- Reconstruction must be verified: apply full replacements and
  `diff-match-patch` patches in block order, then compare the reconstructed
  final text to the post's current body. If they disagree, show the raw
  operations with an explicit "could not reconstruct cleanly" state rather than
  silently presenting a wrong history.
- History is fetched lazily when opened and cached locally; no server-side
  content store.

Why it matters: it is useful to every existing user (authors can show
corrections; readers can see changes) and it is the foundation for every
journalist-facing feature. It also directly uses the property Hive uniquely
has among social chains.

### Bet 2 — Proof & Citation

Turn a post into a citable artifact.

- **Version URLs** such as `/@author/permlink/v/:blockNum` (final route shape
  is a design decision) that always render that exact signed version. The
  latest-version URL remains the normal share link, with a link to copy the
  versioned URL.
- **Citation block**: "Cite this version" copies a human citation and
  downloads CSL-JSON/BibTeX; page `<head>` carries `citation_title`,
  `citation_author`, `citation_publication_date` and JSON-LD with
  `datePublished`, `dateModified`, `version`, canonical URL.
- **Provenance panel** written for non-crypto readers:
  - signed by `@account`'s posting authority at block N;
  - included in transaction `0x…` in block N at 2026-… UTC;
  - block status: confirmed/irreversible (with the caveat that early blocks can
    still be reorganised before finality);
  - authority note if the account rotated keys or uses a multi-party authority;
  - "What this proves" / "What this does not prove" bullets.
- **Evidence export**: download a self-contained JSON bundle containing the
  post's operations, block headers, transaction signatures, authority snapshot
  or proof, a manifest with hashes, and a human-readable README. Opening the
  bundle in `/verify` (or a downloaded offline verifier page) checks it in the
  browser without uploading anything.
- **Verification levels** must be named honestly. Level 1: signature matches
  the account authority at that block, checked against multiple nodes. Level 2:
  transaction inclusion proof against the block's `transaction_merkle_root`
  plus witness signature. Level 3: independent timestamp/second chain. Ship
  Level 1+2 only when the cryptography is actually implemented and tested;
  never label a node lookup as trustless verification.

Why it matters: journalists cannot cite "a tweet that might get deleted".
A version link plus a proof bundle is something they can attach to a story,
send to a lawyer, or archive alongside the article.

### Bet 3 — Hash Anchors & Media Manifests

Deep dive: [Durable media and documents with Hive, IPFS and Arweave](durable-media-anchors.md).

Anchor things that cannot live in a post.

- **Public anchor tool**: pick a local file (or paste text); hash it in the
  browser with SHA-256; broadcast a tiny `custom_json` operation with
  `required_posting_auths: [account]`, id `banksia.anchor`, and a versioned
  JSON payload containing hash, algorithm, byte length, optional label, and
  optional reference to a post. No file upload, no server copy.
- **Post/media manifest**: when composing, record SHA-256 hashes of attached
  images or files in the post metadata or a linked anchor; readers can verify
  the fetched bytes. This is harder than it sounds: the image proxy may
  transcode or resize, which changes bytes. Either verify the original or hash
  a normalized representation and label exactly which bytes the hash covers.
- **WACZ import**: accept a Web Archive Collection Zipped file produced by
  Webrecorder/Starling-style tooling, verify its internal hashes locally, hash
  the WACZ, and anchor that hash on Hive. Do not build a web crawler. Link or
  upload the archive to the user's chosen store (IPFS, Arweave, Internet
  Archive) separately; Banksia only anchors and verifies.
- **Salted / sealed commitments** for sensitive material: commit to
  `H(salt || bytes)` (or hash of ciphertext) and keep the salt/plaintext with
  the intended recipient. A plain SHA-256 of a short or guessable document is
  vulnerable to confirmation attacks: anyone holding a candidate copy can hash
  it and prove what the anchor is. Document the trade-off and never publish
  sensitive plaintext.
- **Newsroom receipt anchors**: a newsroom account anchors a salted hash of a
  bundle received through a secure channel, establishing "we held these bytes
  by this block" without exposing the source, plaintext, or recipient key.
  This is the safe way to give whistleblower-adjacent workflows a timestamp.

Why it matters: document and media provenance is where Hive's small,
consensus-ordered transactions complement content-addressed storage instead of
pretending to replace it. It also gives newsrooms a defensible receipt without
building a leak site.

### Bet 4 — Edit Awareness

Make change visible everywhere, not just on the post page.

- **Edit alerts**: when a saved post, cited post, or watched account publishes
  a new revision, surface a local notification/badge; optionally include
  authority changes (`account_update`) in the same watch stream.
- **Revision feeds**: RSS/Atom and JSON feeds for a post's revisions and an
  account's recent edits, so researchers can monitor without an account.
- **Corrections rendering**: a generated "Corrections" section from revision
  reasons/diffs, or an author-declared corrections post/appendix pattern.
- **Honest compose copy**: in the edit flow, show "Publishing creates a new
  version; earlier versions remain public on Hive" and offer an optional edit
  reason. In the delete flow, explain what deletion does and does not remove,
  and offer a retraction-with-note alternative. Do not nag every keystroke; a
  persistent one-line note in the publish summary is enough.
- **Deleted-post handling**: hide deleted content from feeds, profiles, search
  and normal version links; show a tombstone ("Deleted by author; original
  operations remain in the public chain log") with an explicit, non-indexed
  history affordance for verified researchers. Do not auto-resurrect content
  or make deletion a harassment vector; respect the existing report/abuse
  paths.
- **Revision-aware search**: filters for "edited", first-published date range,
  and "has corrections" once history is indexed locally/upstream; do not index
  deleted content.

Why it matters: durability only builds trust if changes are easy to notice.
Stealth edits are the failure mode this turns into accountability.

### Bet 5 — Verification Surface & Public Schema

Make verification shareable, embeddable and independent of Banksia.

- **`/verify` route**: no login, no upload; drag in a proof bundle or paste a
  transaction id/block/permlink/file hash. Verify local hashes, signatures,
  authority at block time, inclusion, and block status. Results are readable
  and shareable as a local report (do not phone home with file contents).
- **Embeddable card**: a compact "Verified version · block N · hash …" badge
  that a newsroom can put next to an article, linking to Banksia or to its own
  verifier. Render as static HTML/JSON, no third-party JS required.
- **Public JSON schema** for anchors, revision history and proof bundles with
  versioning and test vectors, so other front-ends, HAF indexers and archives
  can interoperate. Prefer JSON Canonicalization (RFC 8785) for hashing JSON
  payloads so implementations agree byte-for-byte.
- **Offline verifier**: a single static HTML file (or bundle) that verifies
  hashes, signatures and Merkle proofs with WebCrypto, usable years from now
  when Banksia or the original host is gone.
- **Accessibility and i18n**: provenance must be plain language, keyboard
  navigable, screen-reader labelled, and not rely on colour alone. Localized
  dates and "what this proves" copy.

Why it matters: serious audiences will not trust a badge only Banksia can
check. The schema and offline verifier are the credibility layer.

---

## 5. Feature backlog and quick wins

Rough sizing is engineering effort, not calendar promises. `S` is days,
`M` is a focused slice, `L` is a workstream with new services/data handling,
`XL` needs a spike/design first.

| Feature | Audience | Effort | Notes / dependency |
| --- | --- | --- | --- |
| Clickable edit count + revision timeline + diffs | All | M | Needs reliable comment-op history source; verify reconstruction against current body |
| As-published version view and version permalinks | Readers, press | S–M | Route + history cache; canonical/latest banner |
| "First published" vs "last edited" labelling | All | S | Uses creation block and latest edit block |
| Optional edit reason in `json_metadata` + corrections display | Authors, newsrooms | S | No protocol change; validate/escape metadata; stripping on edit must preserve it |
| Edit/delete transparency copy | All | S | Composer and delete dialog; align with privacy/abuse policy |
| Citation metadata (`citation_*`, JSON-LD, CSL/BibTeX) | Academics, press | S | Post page head and "Cite" action |
| Provenance panel (signature/authority/status) | Press, readers | M–L | Authority-at-block lookup; multi-sig/authority rotation cases |
| `/verify` local bundle verifier | Press, lawyers, archivists | L | WebCrypto; offline-capable; test vectors |
| Evidence/proof bundle export | Press, archivists | M–L | Depends on verification levels; define schema first |
| Public anchor tool (`custom_json`) | All | M | Posting-key signing; schema; HAF/account-history indexing |
| Salted/sealed anchor mode | Newsrooms | M | Security copy and recipient-key verification; not for anonymous leaks |
| Media hash manifest + verification | Press, readers | M | Proxy/transcoding caveat; decide exact hashed bytes |
| WACZ import/hash/anchor + export | Journalists, archivists | L | Interop with Webrecorder/Starling; don't build crawler |
| Revision RSS/JSON feeds | Researchers | S–M | Reuse feed patterns; no server storage |
| Watchlist edit/authority-change alerts | Existing users | M | Extend existing local watchlist patterns; no push server required |
| Author/blog archive download (Markdown/JSON + manifest) | All | M | Builds on existing read-only blog export/feed work |
| Deleted-post tombstone + explicit historical view | Researchers | M | Privacy/abuse decision required; exclude from search/feeds |
| Revision-aware search filters | Researchers | L | Depends on history index/HAF; phase later |
| Newsroom receipt workflow + multi-sig guidance | Newsrooms | L | Research; likely partner/education before product |
| Cross-anchor to OpenTimestamps/TSA | Legal workflows | M | Independence from Hive witnesses; bundle extension |

**Quick wins first:** clickable edit history, version permalink, edit/delete
copy, edit reason, citation metadata, revision feeds. They are cheap, useful to
current users, and test the data-source assumptions before investing in proof
bundles.

---

## 6. Source protection and the whistleblower boundary

This is the easiest area to get dangerously wrong. Hive is a public append-only
ledger with named accounts and signed operations. Publishing a document,
its hash, an account action, or even a transaction at a distinctive time can
expose a source through network metadata, account linkage, timing correlation,
document fingerprints, writing style, or later legal compulsion.

**Do not:**

- market Banksia or Hive as an anonymous leak channel;
- ask sources to create a Hive account or broadcast anything;
- upload plaintext evidence, documents, images or encrypted archives to
  Banksia servers;
- publish a plain unsalted hash of a sensitive document and call it private;
- imply a block timestamp equals legal protection, admissibility or safety;
- build a "source inbox" or key directory without solving recipient-key
  verification, retention, and operator security.

**Do:**

- route sources to established secure-drop and secure-communication channels
  (SecureDrop, Signal, PGP workflows, lawyer/advocate channels) and link to
  specialist guidance;
- let the **newsroom** anchor a salted hash of a received bundle after secure
  delivery, as a receipt ("we held these bytes by block N") that names the
  newsroom, not the source;
- keep salts/plaintext off-chain and share them only with the intended
  recipient; offer a recipient-verification checklist based on out-of-band key
  confirmation;
- give a clear safety checklist before any sensitive anchor: dedicated
  account vs identity account, network hygiene (don't broadcast from a device
  or node that links to the source), timing correlation, chain analysis, and
  the fact that a commitment cannot be unpublished;
- make the "What this does not prove" copy as prominent as the "Verified"
  label.

The strongest legitimate whistleblower-adjacent use is indirect: a newsroom or
lawyer can prove **when it received** material, and an independent verifier can
check later that a disclosed file matches a prior commitment. That is a
journalism accountability tool, not an anonymity system.

---

## 7. Technical notes and feasibility

### Reading history

- Public RPC nodes expose `get_account_history` (already used for Vault
  payments, 1000 rows/page with `DEFAULT_PAGES=10`, `MAX_PAGES=500`), but not
  every node is an archive with full comment bodies. HAF/indexer services
  (HAfAH, `haf_block_explorer` comment-operations SQL, HiveSQL `TxComments`)
  are the reliable path for full revision operation bodies. The planned W216
  HAF REST adapter is the natural integration point; avoid assuming the
  generic `bridge`/`database` APIs retain historical bodies.
- Query by `(author, permlink)` in block order, including creation,
  updates and `delete_comment`. Distinguish op index within a transaction/block,
  not just timestamp, because multiple operations can share a block.
- Detect whether a `body` is a full replacement or a `diff-match-patch` patch.
  This is an application convention, not a protocol flag. Use a conservative
  detector, require the reconstructed result to match the current body for the
  latest revision, and surface ambiguity instead of guessing.
- `title` and `json_metadata` are full replacements; only `body` may be
  patched. Capture per-revision metadata so edit reasons and media manifests
  survive reconstruction.
- Cache reconstructed versions locally keyed by author/permlink and last
  processed block; fetch lazily on user action. No server-side content store,
  consistent with current architecture.

### Verification

- **Operation signature**: verify the transaction signature against the
  account's posting authority in force at that block. Reconstruct authority
  changes from `account_update`/`account_update2` history or include an
  authority proof in the bundle. Handle threshold/weights and account-level
  authorities (multi-sig), not just a single key lookup.
- **Inclusion**: a block contains `transaction_merkle_root`; a transaction
  inclusion proof plus witness signature is the path to a strong offline
  bundle. The witness schedule and irreversibility rule (75 % threshold;
  one-block irreversibility since HF26) must be modelled and clearly labelled.
  Full light-client verification is a spike, not a weekend feature.
- **Long-term crypto**: Hive account signatures are ECDSA over secp256k1;
  they are not post-quantum. SHA-256 remains a sensible content hash. For
  decades-long legal durability, combine bundles with independent anchors
  (OpenTimestamps/Bitcoin, RFC 3161 TSA) and multiple archival copies rather
  than claiming a single chain is eternal.
- **Timestamps**: block timestamps are consensus-reported by witnesses. For
  court-facing or deadline-critical claims, pair with an independent timestamp
  and documented chain of custody, following WACZ/evidence-preservation
  practice.

### Anchoring

`custom_json` accepts `required_posting_auths`, an `id` within protocol
length limits, and valid JSON
([`hive_operations.cpp` validation](https://github.com/openhive-network/hive/blob/master/libraries/protocol/hive_operations.cpp)).
A minimal schema sketch:

```json
{
  "v": 1,
  "type": "document-anchor",
  "alg": "sha256",
  "hash": "base64url(...)",
  "bytes": 183422,
  "label": "leaked-memo-2026-11.pdf",
  "ref": { "kind": "post", "author": "alice", "permlink": "story" },
  "salted": false,
  "note": "Hash of exact bytes; no file uploaded."
}
```

- Public anchors may include the salt or hash the raw bytes; sealed anchors
  publish only the commitment and deliver salt/plaintext out of band.
- `custom_json` is semantically clean (no fake post/comment), but depends on
  HAF/account-history indexing to be discoverable. Hivemind/bridge content
  APIs will not show it as a post; Banksia needs its own anchor index or
  on-demand lookup by tx/account history.
- A `comment` operation is the wrong container for arbitrary anchors (it
  creates visible content, can be edited/deleted, and pollutes discussions).
  Reserve `comment` metadata for post-attached manifests if needed.
- WACZ compatibility is worth the effort: a WACZ already contains per-resource
  hashes and optional signatures; hashing the WACZ and anchoring that hash adds
  a public time anchor without inventing a new archive format.

### Performance and privacy

- Revision queries can be expensive on older posts; cache locally and show
  skeleton/error states with honest "history unavailable from this node"
  fallbacks.
- `/verify` must not upload files or bundle contents. Verification runs in the
  browser; only explicit user actions share a result.
- Deleting/hiding and history views need a product decision and abuse review
  before launch. The default experience should respect author deletion; the
  archive path should be explicit and reportable.

---

## 8. Prior art and what to borrow

| Project / standard | What it does | Lesson for Banksia |
| --- | --- | --- |
| [Starling Lab — Authenticated Web Archives](https://starlinglab.org/prototypes/authenticated-web-archives/) + [Webrecorder WACZ](https://specs.webrecorder.net/wacz/1.1.1/) | Portable web archive ZIP with resource hashes and optional TLS/x509 signatures; journalism/legal evidence workflows | Adopt WACZ as the capture format; don't build a crawler; anchor the archive hash on Hive |
| [DocumentCloud / MuckRock](https://www.muckrock.com/news/archives/2022/may/04/ffdw-and-muckrock-collaborate-to-bring-documentclo/) | Newsroom document workflow; experiments with decentralized storage (IPFS/Filecoin) | Meet journalists in their existing document workflow; durable content storage is separate from anchoring |
| [CardanoWall — sealed whistleblower evidence](https://blog.cardanowall.com/posts/whistleblower-evidence/) / [Label 309](https://label309.org/) | Hash plaintext, encrypt for recipient, store ciphertext, publish hash + wrapped key on-chain; explicit limitations | Copy the separation of proof and plaintext, manifest/Merkle approach, and brutally honest "does not make you anonymous" copy |
| [OpenTimestamps](https://opentimestamps.org/) | Bitcoin-anchored timestamp proofs | Complement Hive with an independent timestamp for legal/long-term durability; don't claim Hive alone is absolute |
| [Digital Evidence Preservation Toolkit](https://digitalevidencetoolkit.org/) | Guidance/tools for preserving digital evidence | Use as a checklist for chain-of-custody and verifier language |
| [HAF block explorer](https://github.com/openhive-network/haf_block_explorer) / [HAfAH](https://github.com/openhive-network/HAfAH) | Indexed Hive operations and account history APIs | Likely data source for full comment operation bodies and anchor indexing |
| Existing Hive front-ends (PeakD, Ecency, Hive.blog, InLeo) | Publish/edit/read Hive content | None expose first-class diffs, version permalinks, signature provenance or export; this is an open niche |

---

## 9. Principles and non-goals

- **Show the record, not the hype.** Every verification surface states what it
  proves and what it does not in the same visual weight.
- **No account or wallet required to read, cite or verify.** Signing is only
  needed to anchor or publish.
- **Local-first, no new server custody.** No uploaded evidence, no cloud
  archive, no server-held keys.
- **No token, no points, no leaderboard, no "truth score".** Trust is not a
  game metric.
- **No anonymity marketing.** Never imply Hive protects sources.
- **No auto-broadcast of anchors or edits.** Show the exact operation and
  payload before signing.
- **No retroactive resurrection by default.** Deleted content stays out of
  feeds/search; history is explicit and reportable.
- **No dependence on Banksia for verification.** Publish the schema, test
  vectors and an offline verifier.
- **No "immutable" claims that ignore witness governance, availability and
  key compromise.** Say "publicly signed, witness-ordered record" where that is
  what we mean.

---

## 10. Suggested sequence

1. **Spike (no UI commitment):** pick 100 representative posts/comments
   (edited, patched, deleted, key-rotated, multi-sig, long-lived) and prove
   reconstruction and authority lookup work across the chosen HAF/RPC sources.
   Write down failure modes and fallback copy.
2. **Phase 1 — Revision Lens + copy:** revision timeline/diffs, as-published
   version links, edit reason, edit/delete transparency, citation metadata.
   This validates demand using existing chain data.
3. **Phase 2 — Proof & export:** provenance panel with named verification
   levels, `/verify` local checks, evidence bundle export, author archive
   download, revision feeds and local edit alerts.
4. **Phase 3 — Anchors & interop:** public and salted `custom_json` anchors,
   media manifests, WACZ import/hash/anchor, public schema/test vectors,
   independent cross-anchoring, newsroom receipt workflow research.

Each phase should update the roadmap/workstream record as usual and include
security/privacy review, accessible E2E coverage, and honest copy review with
someone who does not work on Hive.

---

## 11. Open questions

- Which history source do we trust for production: specific public HAF
  endpoints, our own indexer, or a fallback chain? What is the retention and
  availability contract? (W216 HAF REST adapter is the obvious starting point.)
- Do deleted posts get an explicit history view at all? If yes, who can reach
  it, how is it excluded from search/feeds, and what is the abuse-report path?
- Is a `custom_json` anchor discoverable enough, or do we need a Banksia-built
  indexer? Who maintains it if Banksia changes hands?
- How far do we take offline verification: signature + node check first, or
  hold the feature until Merkle inclusion and witness-signature verification
  are genuinely independent?
- For sealed commitments, should Banksia ship the tool at all, or only publish
  the schema and point to specialist tools with better operational security?
- What exact wording does `Verified` carry in different jurisdictions, and
  which external timestamp/evidence standards should we cite?
- How do newsroom multi-signature accounts fit current Keychain/HiveAuth
  signing flows, if at all?
- What is the policy for anchors referencing deleted or abusive content?

---

## 12. References

- Hive protocol constants (block interval, transaction/block size, witness and
  irreversibility thresholds): <https://github.com/openhive-network/hive/blob/master/libraries/protocol/include/hive/protocol/config.hpp>
- Hive operations validation (`comment`, `custom_json`, `delete_comment`,
  title/memo limits): <https://github.com/openhive-network/hive/blob/master/libraries/protocol/hive_operations.cpp>
- Hive about / one-block irreversibility: <https://hive.io/about/> and
  <https://inleo.io/@leoglossary/leoglossary-one-block-irreversibility-hive>
- Hive edit content patching tutorial: <https://developers.hive.io/tutorials-javascript/edit_content_patching.html>
- HiveSQL `TxComments` operation columns: <https://docs.hivesql.io/technical-informations/operations/txcomments>
- Hive API definitions: <https://developers.hive.io/apidefinitions/>
- HAF block explorer: <https://github.com/openhive-network/haf_block_explorer>
- HAfAH: <https://github.com/openhive-network/HAfAH>
- Starling Lab — Authenticated Web Archives: <https://starlinglab.org/prototypes/authenticated-web-archives/>
- WACZ 1.1.1 specification: <https://specs.webrecorder.net/wacz/1.1.1/>
- CardanoWall — Whistleblower Evidence: Timestamp It Without Publishing It: <https://blog.cardanowall.com/posts/whistleblower-evidence/>
- Label 309: <https://label309.org/>
- Digital Evidence Preservation Toolkit: <https://digitalevidencetoolkit.org/>
- MuckRock / DocumentCloud and decentralized web: <https://www.muckrock.com/news/archives/2022/may/04/ffdw-and-muckrock-collaborate-to-bring-documentclo/>
- OpenTimestamps: <https://opentimestamps.org/>
