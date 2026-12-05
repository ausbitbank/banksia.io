# W195 — Optional feature workstreams: exploration and decision brief

Date: 2026-12-05
Status: **exploration only**. No runtime code, schema, route or authority change.
Base: `66bbaf42` (`Merge pull request #170 …`), clean working tree.
Scope: the six remaining large optional workstreams listed in the task.

This record separates three things that the roadmap currently mixes:

- **Shipped** — already implemented and verified.
- **Committed follow-up** — explicitly deferred by a shipped workstream and
  still listed in `docs/ROADMAP.md`.
- **Optional idea / non-goal** — not promised; requires an owner decision before
  it becomes work.

Every claim below was checked against the code or the named record. Nothing here
authorises implementation. The last section lists the decisions needed before a
slice can start.

---

## Verdict at a glance

| # | Workstream | The real gap (not the wishlist) | Effort | Risk | Verdict |
|---|---|---|---|---|---|
| 1 | Composer WYSIWYG + gallery media | No gallery insertion, no visual editing, no GIF search, no cross-client metadata check; HTML is only a source toggle | S–L by item | Medium | **Build gallery + metadata check now.** WYSIWYG is a later product choice, not a gap to close by default. |
| 2 | On-chain moderation lists | No list-creation protocol; only `follow`-based subscriptions and local seeds | M per item | High (public, permanent, reputational) | **Later / optional.** Write a protocol only when there is demand and a moderation owner. |
| 3 | Vault tiers + encrypted media | Multi-tier is not real today: one ring key opens every tier. Encrypted media is absent and media URLs leak | M (tiers) / L (media) | High | **Tier isolation is a prerequisite**, not a feature. Build tiers only if multi-tier is committed; media later and only with a hosting/cost model. |
| 4 | HOM shop escrow | No escrow flow; native Hive escrow exists but relocates trust to an agent | L | High (agent, disputes, legal) | **Escrow remains a non-goal for the MVP.** Ship order-integrity/SLA/receipt hardening instead. |
| 5 | Blog side nav + per-post layout | No `navPosition`, no per-post layout override; demo fakes a rail with owner CSS | S–M | Low–Medium | **Build now.** Best first slice: opt-in side rail using the existing nav, default stays `top`. |
| 6 | Locale-prefixed URLs / full i18n routing | 16 locales exist but every URL is English; hreflang cannot express alternates | M (prefix) / L (full tree) | Medium–High (SEO/ops) | **Later.** Reserve locale labels now; add a prefixed allowlist only after a translation/indexing decision. |

**Recommended first implementation slice:** blog `navPosition: 'top' | 'side'`,
default `top`, reusing the existing single `<nav aria-label="Blog">`. Additive,
no schema-version bump, no security surface, no URL change.

---

## 1. Composer WYSIWYG and gallery media

Roadmap: “Composer follow-ups — issue #82”, `docs/ROADMAP.md:579-593`.
Related records: `W70`, `W113`, `W59`, `W74`, `W12`.

### Current implementation

- **Three editor modes only:** Write / Split / Preview
  (`src/pages/compose.vue:4166-4170`). “HTML” is not a fourth mode; it is a
  source toggle (`compose.vue:4153-4157`, `isHtmlMode` at `:4428-4430`) that
  hides the toolbar (`:166-170`).
- **Preview** mounts `src/components/render.vue`, lazy-loads
  `@ecency/render-helper`, then sanitises with DOMPurify
  (`render.vue:35-39`, `:432-448`). Iframe hosts are allow-listed against
  `EMBED_HOSTS` (`render.vue:225-235`) and links are phishing-defanged
  (`:238-315`). The raw body, including HTML source, is what gets published.
- **Autosave and drafts:** 700 ms debounce (`compose.vue:6834-6852`), explicit
  save (`:6899-6911`), flush on hide/unmount (`:6913-6933`), leave guard
  (`:4962-4975`). Drafts are local-only v3 (`src/services/drafts.js:12-22`,
  `:240-274`); history is 2 versions per draft, 20 total, 10-minute throttle
  (`drafts.js:408-412`, `:525-546`).
- **Undo/redo** is native textarea undo only. W70 explicitly deferred custom
  undo/redo, gallery/grid, draft trash and cross-post polish
  (`docs/workstreams/W70-composer-editor-polish.md:51-57`).
- **Media:** toolbar upload, drag/drop and paste (`compose.vue:217-259`,
  `:6582-6619`); signed upload to `images.hive.blog` with per-file queue,
  cancel/retry/progress (`:6274-6293`, `:6387-6555`;
  `src/services/imageHost.js:9-30`). Insertion emits Markdown images and
  optional `<center>` (`compose.vue:6557-6580`).
- **Embeds:** YouTube, Vimeo, 3Speak, Odysee, Rumble, BitChute, DTube, Spotify,
  SoundCloud, Twitch and X (`src/services/embeds.js:106-182`). 3Speak is an
  embed/link only, converted to the Snapie player at render time
  (`render.vue:124-139`, `:527-541`). There is no 3Speak upload.
- **No gallery/grid UI** in `compose.vue` or `MarkdownToolbar.vue` (grep is
  empty). GIFs can be uploaded or pasted (`compose.vue:1077`;
  `src/utils/media.js:8`), and Giphy is proxy-allowlisted
  (`src/services/imageProxy.js:72-73`), but there is no GIF search picker.
- **Metadata:** `buildPostMetadata` writes `app`, `format`, `tags`, `image`,
  `users`, `description`, `ai_tools`, `countdown`, `portfolio`, `collection`,
  `author` and cross-post flags (`src/services/publish.js:203-287`). Edits
  preserve foreign keys (`publish.js:41-66`, `:346-390`). The review dialog
  shows the exact JSON (`compose.vue:1720-1731`).
- **Cross-client verification is absent.** No `get_content` metadata comparison
  exists; the roadmap still lists it (`docs/ROADMAP.md:589-590`).
- **Post analytics** exists only as the account-level `/analytics` page behind
  the 1 HBD/30-day entitlement (`src/router/routes.js:133`;
  `docs/workstreams/W177-entitlements-analytics.md:1-18`), not inside the
  composer.
- **Budget:** initial JS 165 KB (`docs/performance/budgets.json:2`); compose is
  477 KB total / 332 KB route JS (`budgets.json:43-46`). The renderer alone is
  ~126 KB Brotli (`docs/performance/bundle-analysis.md:246`).

### The real deferred gap

| Item | State | Classification |
|---|---|---|
| Markdown / split / preview, live preview, sanitisation | Shipped | — |
| HTML source toggle | Shipped, but publishes raw HTML | Committed follow-up only if parity is promised |
| Gallery/grid insertion | **Absent** | Committed follow-up (#82) |
| Undo/redo | Native only | Optional |
| GIF search | **Absent** (paste/upload works) | Optional |
| 3Speak upload | **Absent** (embed works) | Optional |
| Post analytics in composer | **Absent** | Optional / product-dependent |
| Cross-client metadata check | **Absent** | Committed follow-up (#82) |
| Full WYSIWYG | **Absent by design** | Optional product choice |

The wishlist says “WYSIWYG”; the actual user pain is *inserting rich layouts
without hand-writing Markdown* and *trusting that other Hive clients see the
same post*. A full contenteditable editor is one solution, not the only one.
Nothing in the code requires a new editor library: there is no Tiptap,
ProseMirror, CodeMirror, marked or markdown-it dependency; only
`@ecency/render-helper` and DOMPurify (`package.json:71`, `:80`).

### Proposed architecture and data model

- **Keep Markdown canonical.** `draft.body` remains the only source of truth
  (`drafts.js:248`). A visual mode, if built, must serialise back to Markdown
  and never persist HTML. The existing `render.vue` pipeline stays the only
  renderer.
- **Lower-risk visual path:** enhanced split preview with block affordances and
  slash-command inserters that emit Markdown at the caret, reusing
  `applyMarkdownAction` / `insertBlock` (`src/utils/markdownEditor.js:99-108`,
  `:218-269`). A constrained block editor that emits Markdown is defensible;
  full WYSIWYG needs a serializer and an exhaustive round-trip suite.
- **Gallery format:** no Hive-wide gallery dialect exists. Emit ordinary
  blank-line-separated Markdown images, ordered to match metadata `image`,
  preceded by a harmless marker such as `<!--banksia:gallery-->`. Banksia
  upgrades the marker to a CSS grid; other clients ignore the comment and show
  the images sequentially. Do not emit client-specific HTML.
- **Media pipeline:** upload originals once; derive responsive variants at read
  time with `responsiveImageSrcset` / `resizeImageUrl`
  (`src/services/imageProxy.js:247-288`), as body images already do
  (`render.vue:412-431`). Optionally persist measured dimensions from
  `imageHealth` for CLS; never duplicate files.
- **GIF:** URL paste already works. A search picker is a separate product and
  privacy decision (provider API, key, CORS, tracking).
- **Analytics:** a post-publish “Performance” card can link to `/analytics`
  filtered by permlink; only add an inline panel if the analytics API exposes
  per-post rows.
- **Metadata check:** a script/e2e that calls `condenser_api.get_content` after
  publish/edit, compares app-managed keys, and reports drift. Read-only; no
  broadcast.

### Key UX flows

- Toolbar “Insert gallery” opens a multi-select/reorder dialog, then inserts the
  marker + image sequence at the saved caret.
- Preview renders the marker as a responsive grid; mobile collapses to one or
  two columns.
- Split mode remains the default for authors who want source control; visual
  mode is opt-in per draft, not a forced replacement.
- The editor mode should not change the publish payload; review still shows the
  exact body and JSON.
- Empty/error: if a gallery image fails, keep the Markdown and show a per-image
  fallback, not a broken grid.

### Security, authority and privacy

- **XSS:** HTML mode publishes raw HTML; DOMPurify only protects the Banksia
  preview. A WYSIWYG must never inject editor DOM into `v-html`; serialise to
  Markdown and render through `render.vue`.
- **Proxy leakage:** unknown hosts are proxied by default
  (`imageProxy.js:43-53`, `:208-219`); direct mode warns that it exposes the
  reader IP (`imageProxy.js:18-30`). Gallery thumbnails must use the same proxy
  and must not prefetch originals.
- **GIF provider:** a search API can leak queries and reader IPs; make it
  opt-in or proxy it, and document the provider.
- **A11y:** the existing toolbar has labels and roles
  (`MarkdownToolbar.vue:1-48`); split preview and upload are axe-tested
  (`e2e/a11y.spec.js:170`; `e2e/actions.spec.js:398`). A contenteditable needs
  an explicit textbox role, keyboard block navigation, focus restoration and
  live announcements. Prefer the textarea-plus-preview path for mobile.
- **No new authority.** Publishing remains posting-key; nothing here touches the
  active-key queue.

### Effort, risk, dependencies, tests

| Item | Effort | Risk | Notes |
|---|---|---|---|
| Gallery insert + marker renderer | M | Medium | Markdown portability; renderer change |
| Enhanced preview / block insert | S–M | Low | Reuses markdownEditor |
| GIF URL detection | S | Low | Mostly already works |
| GIF search picker | M–L | High | External provider/privacy |
| Custom undo/redo | M | Medium | Editor state model |
| Full WYSIWYG | L | High | New library, serializer, bundle |
| Composer/per-post analytics | M | Medium | Analytics API/entitlement |
| Cross-client metadata check | S–M | Low | `get_content` script/e2e |

Tests: unit round-trip + gallery parser + metadata
(`tests/unit/markdown-editor.spec.js`, `media.spec.js`, `publish.spec.js`);
E2E mode/gallery/preview (`e2e/actions.spec.js:474-518` pattern); axe at
1440/390 (`e2e/a11y.spec.js:170`); `bun run perf:check` against
`docs/performance/budgets.json`.

### Product decisions

1. WYSIWYG vs enhanced preview vs Markdown-emitting block editor?
2. Gallery dialect: marker + image sequence, or a new `banksia_gallery`
   metadata key?
3. Persist editor mode per draft, or keep drafts content-only?
4. GIF search provider, key and privacy posture; or paste-only?
5. Is per-post analytics gated by the paid plan, and does the API expose
   permlink rows?
6. Must Markdown/Visual/HTML round-trip losslessly, or is HTML explicitly
   one-way?

### Recommendation

**Build now:** gallery insertion (portable marker + image sequence), enhanced
preview/block insert, cross-client metadata verification.
**Later:** custom undo/redo, composer analytics, 3Speak upload, GIF search.
**Non-goal for now:** full WYSIWYG, storing HTML/editor DOM, third-party GIF
search without a privacy decision.

### First safe slice (composer)

Extend `markdownEditor.js` with a `gallery` action that emits blank-line-separated
Markdown images plus `<!--banksia:gallery-->`; teach `render.vue` to upgrade the
marker to a CSS grid using existing proxied `srcset` helpers; add one toolbar
button, unit round-trip tests and an E2E/axe check. No new dependency.

---

## 2. On-chain moderation lists

Roadmap: “Optional moderation work — issue #94”, `docs/ROADMAP.md:595-609`.
Related records: `W73` (five files), `W74`–`W78`.

### Current implementation

- **Local discovery directory:** a hand-verified seed set in
  `src/services/moderationLists.js:8-81` with owner, type
  (`mute`/`blacklist`), group, status, known count, `asOf` and caution. It is
  shown unsubscribed by default (`:83-92`).
- **Subscriptions are ordinary `follow` custom_json**, not list creation.
  `src/services/followLists.js:1-7`, `:55-68` builds the subscription;
  `src/services/followOps.js:29-57` composes the full `what` array and sets
  `required_posting_auths` (`:51-54`). The queue classifies it as posting
  (`src/services/queueAuthority.js:78-82`). Nothing is auto-broadcast.
- **Chain reads:** 5-minute TTL, 10k index cap, 20 followed lists
  (`src/services/moderationData.js:14-17`); reads
  `bridge.get_follow_list` for `muted`, `blacklisted`, `follow_muted`,
  `follow_blacklist` (`:140-224`). The store caches a 10-minute snapshot capped
  at 5,000 names (`src/stores/moderation.js:29-31`, `:162-213`).
- **Policy engine:** pure `decideContent` (`src/services/moderationContent.js:195-556`)
  and fail-closed `decideSkin` (`src/services/moderationPolicy.js:207-308`);
  five presets (`moderationContent.js:110-115`).
- **Local settings:** schema v2 per account `hive:moderation:v1:<scope>`, caps
  300 items / 200 authors / 500 voters / 200 owners
  (`src/services/moderationSettings.js:19-58`, `:127-187`); overrides in
  `src/stores/moderation.js:535-625`.
- **Downvote transparency** is per-account only
  (`docs/workstreams/W73-downvote-transparency.md`); coordination heuristic in
  `src/services/downvotes.js:12-14`, `:228`.
- **Safety floor** defaults on, reads `@hive.blog`’s muted list, 10k cap,
  30-day cache (`src/services/safetyFloor.js:13-33`, `:178-218`).
- **On-chain list creation: not found.** Only `follow` subscriptions exist. No
  `banksia_moderation` namespace, no labeler reader (`grep` for “labeler” finds
  no service).

### The real deferred gap

| Item | State | Classification |
|---|---|---|
| Local list directory, subscriptions, policy, overrides | Shipped | — |
| On-chain list create/update | **Absent** | Committed optional follow-up |
| Third-party labelers | **Absent** | Optional |
| Cross-account aggregate signals | **Absent** (only own history) | Optional / high risk |
| Moderation notification opt-ins | **Absent**; no real list-event source | Optional |

This is not a missing button. It is a missing **public protocol** plus a trust
model. `W73-moderation-implementation-plan.md:44-46` says not to invent a
notification source; `W73-lists-community.md:135-141` defers list creation.

### Proposed protocol and data model

Posting-signed, append-only `custom_json`, e.g. id `banksia_moderation`:

```json
["list_update", {
  "v": 1,
  "op": "create|put|add|remove",
  "list": {"id": "owner/slug", "name": "…", "type": "mute|warn|allow",
           "description": "…", "created": "…"},
  "entries": [{"account": "…", "reason": "…", "evidence": "https://…"}],
  "replaces": "<trx_id>"
}]
```

- **Naming:** `owner/slug` plus event `trx_id`; custom_json has no permlink.
  Optionally pair with a normal post whose metadata points at the list, but do
  not require a community (avoids namespace capture).
- **Versioning:** explicit `v`; unknown versions fail closed, matching
  `moderationSettings.js:131-132`.
- **Types:** keep `mute` and `warn` distinct; add `allow` only if it ships.
- **Authority:** posting key, `required_posting_auths: [owner]`, same as
  `followOps.js:51-54`. One queued, reviewable broadcast per change.
- **Local-first:** a remote list is a *reference*. Show owner, version, date,
  count, partial state and evidence. Never auto-subscribe or auto-apply.
- **Labelers:** treat a labeler as a signed list source; allowlist by account
  with owner/description/date/coverage/appeal. Verify the claimed owner is in
  `required_posting_auths`; state the RPC trust boundary if the client does not
  verify the transaction itself.
- **Aggregation:** viewer-side only, over sources the user explicitly added.
  k-anonymity floor (e.g. N ≥ 5 independent owners), time window, per-source
  weight cap, decay, overlap display. Default off, never a verdict.
- **Notifications:** bridge has account notifications and mark-read
  (`src/services/notifications.js:146-169`;
  `src/components/notifications.vue:427-438`), but no list-event stream. Polling
  account history for list events is new read work; do not fake it.

### Security, authority and privacy

- On-chain membership is public and permanent. Warn before publishing a list.
- Posting key only; no active key. Fail closed on authority mismatch
  (`queueAuthority.js:88-120`).
- Poisoning, defamation and harassment are the dominant risks. Mitigations:
  provenance, independent sources, caps, no auto-punishment, local override,
  appeal/removal path for the list owner.
- No server sync, no hidden global list, no global downvoter leaderboard.
  Remote data never silently overrides local policy.

### Effort, risk, dependencies, tests

| Item | Effort | Risk |
|---|---|---|
| On-chain list create/update | M | Public spam, schema lock-in |
| Labeler consume + allowlist | M | Trust capture |
| Aggregate signals | M–L | False positives, harassment |
| Notification opt-in | S–M | No event source |

Tests: unit protocol builder/parser/normalizer, authority and partial reads;
extend `tests/unit/moderation-*.spec.js`, `follow-lists.spec.js`; E2E reuse
`e2e/moderation.spec.js:911-940` queue assertion.

### Product decisions

1. Namespace and schema owner; create-vs-put semantics and retention.
2. Public-membership warning copy; are allow-lists in scope?
3. Labeler allowlist vetting and appeals.
4. Aggregation k, default state, and whether it ships at all.
5. Notification source and default.
6. Does discovery stay curated, or become registry-based?

### Recommendation

**Later / optional.** Add a pure, unbroadcast protocol module and read-only
“inspect a published list” only when a real moderation owner asks for it. Do not
build aggregation or labelers speculatively.

**Non-goals:** hidden global list, automatic punishment from heuristics, global
downvoter leaderboard, server aggregation/sync.

### First safe slice (moderation)

Pure `moderationListProtocol.js` (build/parse/normalize, `v: 1`, posting auth)
with unit tests, plus a read-only inspect panel showing provenance/partial state.
No broadcast, no auto-subscribe.

---

## 3. Banksia Vault tiers and encrypted media

Roadmap: “Banksia Vault follow-ups — W89”, `docs/ROADMAP.md:742-774`.
Protocol: `docs/integrations/vault-protocol.md`;
relay: `docs/integrations/vault-relay.md`,
`docs/integrations/vault-relay-hosting.md`.

### Current implementation

- **Single tier.** Plan id `member`; multi-tier, trials, gifts, annual and
  lifetime are explicitly out (`docs/workstreams/W89-premium-memberships.md:25`,
  `:54`, `:361`). Settings accept a `tier` string
  (`src/services/vaultSettings.js:31`, `:138`, `:471-478`), and posts/bulletins
  carry it (`src/services/vaultPayload.js:197`, `:244`;
  `src/services/vaultGrant.js:96-111`).
- **Critical finding: `tier` is not an access boundary.** One `ringKey` wraps
  every reader (`src/services/vaultBulletin.js:439-445`), and unlock uses the
  entry’s tier only to rebuild the grant header, then opens the same keyring
  (`src/services/vaultUnlock.js:500-502`). There is no `tierKeys` structure
  (`grep` finds none). Today every member can decrypt every tier’s content.
- **Key hierarchy (current):** passphrase envelope (PBKDF2-SHA256 310k +
  AES-GCM) protects the creator vault (`vaultKeys.js:1-10`, `:167-184`;
  `vaultEnvelope.js:26-32`); per-period content key `K_kid` and ring key
  `K_ring`, plus keyring `{kid: K_kid}` (`vaultKeys.js:145-156`;
  `vault-protocol.md:190-197`); reader P-256 key in IndexedDB
  (`vaultReaderKey.js:1-15`, `:301-327`); grant wraps `K_ring` via
  ECDH+HKDF+AES-GCM (`vaultCrypto.js:495-536`).
- **Devices/grants:** creator or relay wraps keys for registered device keys;
  readers register device public keys in `posting_json_metadata`
  (`vaultDevices.js:86-232`; `vault-protocol.md:172`).
- **Payload is text-only:** inline ciphertext or up to 32 companion comments,
  500 KB plaintext (`vaultPayload.js:21-35`, `:437-446`). Media is a warning
  only (`vaultCompose.js:318-323`; `compose.vue:4347`); image/video URLs inside
  encrypted text remain public once known (`vault-protocol.md:91`).
- **Relay:** optional delegated issuer with a posting-key certificate
  (`vaultRelay.js:108-208`, `:280-357`); encrypted per-period bundle upload and
  lazy monthly rotation (`vaultRelaySync.js:360-423`); certificates revocable by
  rewriting `blog.vault` without `relay` (`vault-relay.md:56-58`). The managed
  relay receives the bundle passphrase, therefore the keyring
  (`vault-relay.md:104-113`).
- **Payments:** HOM product post is money truth (`vaultProduct.js:1-11`,
  `:421-455`); HBD transfer/recurrent transfer with reader key in the memo
  (`vaultPayments.js:112-137`, `:191-231`); direct-to-creator, 0% fee, no
  escrow (`vaultProduct.js:223-225`).
- **Scaffolding:** gift memo `gift_for` is parsed and excluded from subscriber
  rows (`vaultPayments.js:112-137`, `:164-179`; `vaultBulletin.js:399-413`),
  but there is no issuance/redemption. Bulletin `claims: []` is reserved
  (`vault-protocol.md:534`, `:556`) with no codec. Annual recurrence (8760 h) is
  accepted (`vaultPayments.js:23-24`; `vaultBulletin.js:347-366`) but has no
  product UX. Lifetime is absent.

### The real deferred gap

The headline is **not** “add encrypted media”. It is:

1. **Tier isolation must exist before multi-tier can be advertised.** Shipping
   tier labels on one shared ring key would be a security/correctness lie.
2. Trials/gifts/claims need a real signed claim and nullifier model, not just a
   memo field.
3. Encrypted media needs a blob format and a hosting/cost/DMCA model; signed
   URLs alone are weaker (server credentials, URL leakage, access-pattern
   exposure).
4. Relay rotation is documented for certificates/bundles, but archive
   re-encryption after compromise has no tool (`W89:344-346`;
   `docs/SECURITY.md:329-334`).

### Proposed architecture and data model

**Per-tier keys.** Store `tierKeys: { tier: { ringKid, ringKey, keyring } }` in
the creator vault. Each tier gets its own ring key and tier-scoped bulletin
entries (`entries` per tier, or `tiers: { patron: { keyring, entries } }`).
Upgrades issue the higher entry; downgrades omit it next period (forward-only).
Reader selects the keyring matching post metadata and fails closed on mismatch
(the `vaultUnlock.js:465-505` seam). No bulk re-encryption for tier changes.

**Trials/gifts/claims.** Signed creator certificate
`{v, codeHash, tier, days, maxRedemptions, expires, nullifierScope, sig}`, shared
as a link/code. Redemption broadcasts a posting-signed `custom_json` or
zero-value transfer memo with `{codeHash, account, nullifier}`. Creator/relay
verifies signature, expiry, count and nullifier, then issues a tier entry.
Trials must not auto-convert to recurring; gifts target registered device keys.
Annual = 8760 h recurrence plus a one-time/recurrent product. Lifetime should be
an explicit signed claim with a revocation model, not an infinite `expires`.

**Encrypted media.** Per-blob random `K_blob`; chunked AES-GCM with AAD
`banksia.vault.media.v1|blog|permlink|blobId|tier|bytes|sha256`; wrap `K_blob`
under the tier key via HKDF and store it in the encrypted payload:
`media: [{id, alg, iv/ct, bytes, hash}]`. Ciphertext is content-addressed on
Blossom/IPFS/relay object storage; the URL is public but useless without the
wrapped key. Omit filenames and exact MIME; pad sizes. **Signed URLs are a
non-goal** as the primary mechanism: they require bucket credentials, leak via
copy/referrer/logs, expose access patterns, and let the host identify readers.

**Relay rotation.** Keep certificate renewal + monthly bundle; on relay
compromise rotate per-tier ring keys next period, re-wrap readers and revoke the
certificate. Full archive remediation needs a re-encryption tool (not present).

### Key UX flows

- Creator defines tiers and prices in the Vault dashboard; each premium post
  targets a tier.
- Reader pays, receives a grant for that tier; higher tiers do not unlock from a
  lower grant.
- A gift/claim link shows the tier, duration, expiry and redemption count before
  the recipient signs.
- Media upload shows encryption progress, size and the fact that the URL alone
  is not access; failure keeps the post text-only.
- Revocation/expiry shows the affected tier and whether old posts remain
  readable.

### Security, authority and privacy

- **No server-side key custody** is the base constraint. The managed relay is
  already custody-adjacent because it receives the bundle passphrase; scope it
  to the current period where possible and document that it can mint grants.
- **Malicious relay:** can issue arbitrary grants, withhold grants and read
  current/archive content; it cannot forge a non-delegated creator signature or
  change past ciphertext. Short certificates, scoped scopes and rotation limit
  the blast radius.
- **Metadata leakage today:** `bytes`/`cbytes`, `kid`, `tier`, permlink, reader
  thumbprint, payment amount and subscriber count
  (`vaultPayload.js:242-244`; `vaultPayments.js:125-135`;
  `vaultBulletin.js:696-700`). Media adds blob size, MIME, fetch timing and URLs.
- **Revocation is forward-only**; old grants/ciphertext remain
  (`W152:45-56`). Revoke per tier by omitting that tier entry.
- **DMCA/abuse:** encrypted blobs cannot be scanned. Choose creator warranty +
  report path + gateway takedown, or refuse hosted media. Chain ciphertext is
  permanent (`docs/SECURITY.md:405`; `vault-protocol.md:2184`).
- **Authority:** posting key for bulletins/settings/claims; active key only for
  subscription/payment, never auto-broadcast.

### Cost model

- On-chain bulletins cost RC, not HBD: ~180–230 B per changed reader tuple per
  period; 512-shard manifest ~34 KB; practical ceiling ~140,000 members/blog
  (`docs/SECURITY.md:362-368`; `vaultBulletin.js:31-48`).
- Relay hosting is currently a flat 2–5 HBD/month per blog, text-only, no
  content hosting (`vault-relay-hosting.md:58-73`, `:324`).
- Encrypted media changes the model: storage ≈ object size × retention;
  bandwidth ≈ size × views. A 1 MB image at 1,000 views/day is ~30 GB/month.
  There is no current budget for this (not found). Paid hosting needs per-tenant
  quotas, egress metering, backup and abuse handling.

### Testnet-only verification plan

Pure/mocked seams already exist: `wrapRingKey`/`unwrapRingKey` and grant headers
(`tests/unit/vault-crypto.spec.js:324-357`; `vault-grant.spec.js:64-80`);
bulletin entries (`vault-bulletin.spec.js:208-300`); unlock/tier/expiry
(`vault-integration.spec.js:188-276`); memo/payment (`vault-payments.spec.js`;
`vault-integration.spec.js:523-537`); relay bundle/cert/provider
(`vault-relay*.spec.js`); E2E mocked vault flows (`e2e/vault.spec.js:499-1482`).

Testnet-only: real `recurrent_transfer`/cancel fill semantics, claim
`custom_json` broadcast, media upload/download through a stub gateway,
signed-URL expiry. No live HBD or Lightning is needed.

### Effort, risk, dependencies, tests

| Item | Effort | Risk | Depends on |
|---|---|---|---|
| Per-tier key hierarchy + bulletin/reader | M | High (wire/AAD change, v2 migration) | keyring/bulletin, relay bundle |
| Trial/gift claim codec + nullifier | M | Medium (replay, sybil) | claim format, auto-issue |
| Annual product UX | S–M | Low | recurrence supports 8760 h |
| Lifetime | M–L | High (abuse/refund) | policy |
| Encrypted media envelope + blob store | L | High (cost, abuse, CSP) | hosting/portal, quotas |
| Relay per-tier bundle/rotation | M | Medium | relay repo |
| DMCA/abuse process | M–L | Legal | provider policy |

Tests: pure crypto vectors; property tests for tier isolation and re-wrap;
mocked payment/claim replay; E2E mocked media unlock; testnet smoke only for
chain ops.

### Product decisions

1. Tier names/prices and whether tiers are cumulative or exclusive.
2. Trial length, one-per-account, and whether a trial can convert.
3. Gift model: prepaid claim code vs direct recipient grant; refundability.
4. Annual discount; does lifetime exist at all?
5. Media hosting: Banksia-operated (cost, DMCA) vs creator-supplied public blob
   store.
6. Per-tier isolation vs “all members see all tiers” (cheaper, weaker).
7. Relay trust: accept managed-relay custody of the archive keyring, or scope it
   to the current period.
8. Bandwidth quotas and overage pricing.

### Recommendation

- **Do not ship tier labels before tier isolation.** Build the per-tier key
  hierarchy first if multi-tier is committed; it is a prerequisite, not a
  feature.
- **Encrypted media later**, and only with a hosting/cost/DMCA decision.
- **Non-goal:** server-side key custody/decryption, DRM, scanning encrypted
  blobs, lifetime passes without revocation, signed URLs as the primary media
  mechanism.

### First safe slice (Vault)

Add `tierKeys` to the creator vault and a tier-scoped
`buildBulletinEntries`/`unlockWithGrant` path with unit tests proving a `patron`
entry cannot unwrap `member` content. No UI, no wire break.
Second slice: pure claim-token codec + nullifier validator wired to the reserved
`claims` field, no broadcast.

---

## 4. Hive Open Market shop escrow

Roadmap: “Optional portfolio/shop follow-ups — W87/W88”,
`docs/ROADMAP.md:722-740`.
Docs: `docs/HIVE_OPEN_MARKET.md`.
Related records: `W87`, `W88`, `W91`, `W92`, `W99`, `W114`, `W140`, `W169`.

### Current implementation

- **Catalog:** a product is a normal Hive post with
  `json_metadata.content_type = "product"`; keys `version`, `currency`
  (`HIVE:HBD` or `HIVE:HIVE`), `price` (≤3dp), `status`, optional
  `subscription` + recurrence (24–8760 h), tags and https image
  (`src/services/productDraft.js:15-43`, `:178-200`). Chain metadata is
  canonical; market-api is discovery only and its milli-unit price is ignored
  (`src/services/hiveMarket.js:3-7`, `:40-42`, `:354-411`).
- **Normalization:** rejects bad currency/price/status/recurrence, dedupes by
  `author/permlink`, skips malformed rows, surfaces transport failure as an
  error (`hiveMarket.js:114-175`, `:307-352`).
- **Cart:** localStorage product refs + quantities only (qty 1–99); no prices
  or sellers stored (`src/stores/cart.js:1-6`, `:88-146`). Checkout refetches
  products and re-derives amount/memo (`src/services/shopCart.js:1-5`,
  `:232-302`).
- **Payment:** direct `transfer` or `recurrent_transfer` to the seller with memo
  `{"product":"author/permlink","quantity":N}` (`shopCart.js:147-180`;
  `hiveMarket.js:185-190`). One operation per line, queued for wallet review,
  never auto-broadcast (`src/pages/checkout.vue:53-57`, `:686-700`). 0% platform
  fee; amount is product total × quantity (`shopCart.js:147-179`).
- **Orders:** re-read from public `get_account_history` (3 × 1000 rows) plus
  `find_recurrent_transfers`; no server DB (`src/pages/orders.vue:7-13`,
  `:622-623`, `:695`, `:718-735`). A row requires the memo product author to
  equal the transfer recipient, preventing fake attribution
  (`src/services/shopOrders.js:204-206`; `W114:41-44`).
- **Seller trust:** account age, reputation, post count, “edited” note; context,
  not protection (`src/services/shopSeller.js:1-5`, `:59-82`;
  `BlogProduct.vue:157-182`).
- **Warnings:** explicit no-escrow/no-custody copy on shop header, product,
  cart, checkout, pay, orders, authoring and settings
  (`BlogShop.vue:7-11`; `BlogProduct.vue:208-214`; `cart.vue:205-207`;
  `checkout.vue:53-57`, `:197`; `pay.vue:80-84`; `orders.vue:299`;
  `ProductFields.vue:162`; `blogSettings.vue:738`).
- **Escrow plumbing:** the four ops are already whitelisted as active
  (`src/services/queueAuthority.js:31-34`), mapped
  (`src/services/hiveOperations.js:35-39`) and date-normalized
  (`src/services/hiveTx.js:84-87`). There is **no shop escrow builder, agent
  model, fee quote, dispute UI or order parser support**.

### Is escrow feasible without custody?

Technically **yes**, without server custody, multisig or smart contracts: Hive
has native `escrow_transfer`, `escrow_approve`, `escrow_release` and
`escrow_dispute`. Funds are held on-chain by a named **agent** until the parties
ratify/release/dispute; the agent earns a fee
(`docs/HIVE_OPEN_MARKET.md:564-581`; ops already whitelisted). Hive has no
general smart contracts; HTLC is not a native transfer primitive; multisig
authorities are account-level, not per-order conditional delivery.

But “trustless escrow” is **not** feasible. Hive escrow relocates trust to the
agent. Banksia would either become the agent/arbiter (custody-adjacent
reputation and legal exposure) or depend on unknown third-party agents. It also
breaks HOM-core compatibility and needs arbitration capacity, deadline UX, fee
handling and dispute policy; it still does not resolve off-chain quality
disputes automatically (`docs/HIVE_OPEN_MARKET.md:576-581`, `:703-704`).

Distinguish:

- **Escrow** = conditional money movement via an agent.
- **Trust/reputation** = public signals, no control of funds (`shopSeller.js`).
- **Dispute workflow** = evidence/response/refund policy; can exist without
  custody, but without escrow it is advisory.

### Honest MVP alternatives

| Item | State | Effort | Notes |
|---|---|---|---|
| Pre-order/inquiry via product comments | Not implemented | S | No new protocol, no PII on-chain |
| Seller response-SLA metadata | Not implemented | S | Namespaced key; “advertised, not guaranteed” |
| Public order timeline | Partly (`/orders` exists) | M | No fulfilment status without seller input |
| Purchase-bound reviews as `custom_json` | Designed (`HIVE_OPEN_MARKET.md:485-510`), not implemented | M–L | Public buyer↔purchase link; sybil/abuse/edit policy unresolved |
| Shipping fields | Proposed (`HIVE_OPEN_MARKET.md:512-539`), not implemented | M | Never put addresses in public metadata/memo |
| Fiat/on-ramp | None | — | Informational estimates + regulated partner links only |
| Fee model | 0% platform, network RC only | — | Any take-rate implies custody/invoicing/legal |

Also consider **order-integrity hardening**: the current order view does not
cross-check the paid amount against the product price
(`W99-blog-shop-hardening.md:77-79`), so a mismatch is invisible. A read-only
badge would address a real residual risk without changing payment semantics.

### Security and privacy

- **Memo leakage:** transfers and memos are public forever. Adding address or
  contact data to a memo leaks it (`HIVE_OPEN_MARKET.md:47-48`, `:338`,
  `:545-551`). Current memo carries only product/qty; keep it that way.
- **Impersonation:** seller is chain-derived; recipient must match memo author
  (`shopOrders.js:204-206`); no URL-supplied seller (`shopCart.js:3-5`).
  Lookalike accounts/avatars remain a social risk.
- **Payment proof:** txid is exposed and linkable (`shopOrders.js:213-217`), but
  amount is not verified against price; history is display data, not a receipt
  guarantee.
- **Refunds:** voluntary seller transfer only; irreversible.
- **Tax/reporting:** shop tax/invoice handling is not found. W56 tax work is
  exchange-related.
- **No auto-broadcast:** active-key actions stay wallet-approved.

### Effort, risk, dependencies, tests

| Item | Effort | Risk | Depends on |
|---|---|---|---|
| Native escrow flow | L | High (agent, disputes, legal) | Agent policy, escrow parser/UI, fee UX |
| Purchase-bound reviews | M–L | High (privacy, abuse) | Versioned schema, moderation, purchase verification |
| Shipping/fulfilment metadata | M | Medium (PII, interop) | Namespaced schema, encrypted memo support |
| Inquiry + SLA badge | S | Low | Copy/metadata only |
| Receipt export / timeline | S–M | Low | Existing chain reads |
| Order amount-vs-price check | S | Low | Existing reads |

Existing tests cover parsing, cart math, order classification, seller signals,
membership guards and E2E shop/cart/checkout/orders with axe
(`tests/unit/hive-market.spec.js`, `shop-cart.spec.js`,
`shop-orders.spec.js`, `shop-seller.spec.js`, `cart-page.spec.js`;
`e2e/blog.spec.js:601-736`). Add tests only for new observable behaviour.

### Product decisions

1. Will Banksia ever act as escrow agent/arbiter, or only route to third-party
   agents?
2. If third-party: allowlist, liability, fee disclosure, dispute SLA?
3. Reviews: purchase-bound public reviews or reputation-only? Moderation,
   refund and edit policy?
4. Support physical goods at all, given encrypted-memo UX gaps?
5. Keep 0% fee, or introduce a fee (requires custody/legal)?
6. Fiat estimates/on-ramp partners and disclaimers.
7. Default checkout: direct only, or opt-in escrow?

### Recommendation

**Escrow remains a non-goal for the MVP.** It is technically possible with a
native Hive agent but not trustless, and it turns Banksia into an arbiter.
**Build now/later:** order amount-vs-price integrity badge, seller-advertised
response SLA, local receipt export, and an inquiry link. Keep the existing
no-escrow copy on every payment surface.

**Explicitly unsupported:** escrow-by-default, server custody, card/fiat
settlement, automatic refunds/chargebacks, guaranteed delivery, shipping
calculation as a protocol requirement, ratings score, server order DB,
auto-broadcast.

### First safe slice (shop)

Add a read-only order-integrity check that compares each chain order amount
against the current product price and badges mismatches. No signing or payment
change.

---

## 5. Blog side navigation and per-post layout

Roadmap: “Optional blog customisation follow-ups — W85”,
`docs/ROADMAP.md:698-708`, and “W86”, `:710-720`.
Related records: `W85`, `W86`, `W131`, `W138`, `W170`.

### Current implementation

- **Settings live on-chain** at
  `posting_json_metadata["banksia.io"].blog` (legacy `hive.ausbit.dev` fallback)
  via posting-key `account_update2`; writes are read-merge-write and preserve
  profile/theme (`src/services/blogSettings.js:3-9`, `:704-733`, `:740-770`).
- **Schema v1**, `BLOG_SCHEMA_VERSION = 1` (`src/config/blog.js:11`); key list
  at `blogSettings.js:50-58`; enums layout grid/list/magazine, width
  narrow/comfortable/wide, typography, hero (`:60-63`); blocks max 10
  (`:64-66`, `:319-361`); nav array `{label,href}` max 6
  (`:26`, `:179-204`); defaults `:504-542`; 12 KB bound
  (`src/config/blog.js:16`, `blogSettings.js:688-690`).
- **Normalization:** unknown keys warn, not reject (`:557-559`); version must
  equal 1 (`:561-562`); enums clamp/fallback (`:170-177`); nav href allowlist
  `^(/(?![/\\])…|https://…)` (`:43`, `:197-199`); CSS sanitised
  (`:479-501`); size cap (`:688-690`).
- **Existing nav is top-only:** hard-coded Blog/About/Contact plus conditional
  Portfolio/Shop/Membership, then `blog.navLinks`, then RSS
  (`src/layouts/BlogLayout.vue:38-56`); sticky header (`:178-185`); mobile
  wraps to a new row (`:371-391`). The demo fakes a sidebar by restyling
  `.blog-header` with owner CSS
  (`demo/blog-banksia-demo/custom.css:42-52`, `:171-178`).
- **Layout/width/reader mode:** shell classes `blog-shell--{width}`,
  `--{mode}` (`BlogLayout.vue:4`, `:150-152`); reader mode is a local
  preference (`:59-71`; `src/stores/blog.js:228-236`, `:370-379`). Page width is
  per-blog; `BlogPost` has an independent max-width
  (`src/pages/blog/BlogPost.vue:92-99`).
- **Blocks** render in `BlogHome.vue:25-183` (hero/pinned/archive/about/contact/
  text). Custom CSS is injected via a `<style>` and re-sanitised
  (`BlogLayout.vue:479-523`).
- **Per-post metadata precedent:** posts already carry
  `json_metadata.portfolio: true`, written by the composer
  (`src/services/publish.js:203-249`; `src/services/blogPortfolio.js:47-58`),
  plus `collection`, `countdown`, `cross_post`. That is the natural transport
  for a per-post layout override.

### The real deferred gap

- **No side navigation:** there is only a top nav; no `navPosition`, sections or
  ordering model (`grep` for `navPosition`/`sideNav` is empty). W131 recommends
  `navPosition` (`W131:95`).
- **No per-post layout override:** `BlogPost` derives layout only from blog
  settings (`BlogPost.vue:2`, `:429-452`; store `:263-268`).
- Both are explicitly deferred (`docs/ROADMAP.md:703`, `:714`; `W85:36-37`;
  `W86:35-36`).

### Proposed data model

- **Side nav (blog-level, optional, no version bump):**
  `navPosition: 'top' | 'side'`, default `top`. Reuse the existing `nav` array
  and built-in links, so one field yields a vertical rail; ordering is built-ins
  then custom links. Optional later: bounded
  `navSections: [{title, links[]}]` (max 3 × 6) reusing `NAV_HREF_RE`
  (`blogSettings.js:43`) and plain-text checks (`:156-168`).
- **Per-post override:**
  `json_metadata.banksia_layout = { layout?: 'grid'|'list'|'magazine', width?: 'narrow'|'comfortable'|'wide', hideSidebar?: boolean }`.
  Reuse `LAYOUTS`/`WIDTHS`; reject unknown keys with a warning; cap at ~300
  bytes.
- **Precedence:** post override > blog `layout`/`width` > defaults. Block-level
  layout still wins for archive/pinned sections (`BlogHome.vue:609-620`).
  Reader mode remains independent and only overrides author mode
  (`stores/blog.js:228-236`).
- **Fallback:** invalid/oversized/malformed override is ignored wholesale; render
  with blog settings. Never 404 or blank. Same degradation pattern as
  `readBlogSettings` (`blogSettings.js:704-733`).

### Key UX flows

- **Desktop:** sticky left rail inside `.blog-shell`, main offset; one
  `<nav aria-label="Blog">` reused (`BlogLayout.vue:38`); active link via
  existing router classes (`:39-43`).
- **Mobile:** keep the current wrap-to-new-row header nav
  (`BlogLayout.vue:371-391`) or a drawer. Avoid a second hidden nav landmark.
- **Empty states:** built-in links always present; hidden/absent links omitted;
  no nav → header still shows brand/actions.
- **Settings editor:** add a “Navigation position” select to the existing
  navigation block (`blogSettings.vue:396-407`, `:1942-2002`). A true live
  preview does not exist (`W131:94`); a static link-list preview is the safe
  increment.

### Accessibility

- One `<nav aria-label="Blog">`; if rail and mobile bar both exist, render one
  at a time (CSS-only hiding still exposes both to assistive tech).
- Keep the existing skip link first in focus order (`BlogLayout.vue:10`,
  `:162-176`); `main` is the route-change focus target (`:78`).
- DOM order header → nav → main; mobile drawer needs `aria-expanded`, Escape,
  focus trap/restore.
- Sidebar section titles must not create stray `h1`s.
- Active state must not rely on colour alone; contrast is audited by
  `blogCssContrast.js` (warn-only, `W170:35-44`).
- Reduced motion is already honoured (`BlogLayout.vue:154-160`, `:367-369`).
- Axe harness exists at 1440/390 (`e2e/blog.spec.js:241-246`, used at
  `:431`, `:459`, `:513`); add side-nav and drawer states.

### Cache and metadata impact

- Settings reads use a 15 s account cache
  (`src/services/chainData.js:32-33`, `:67`); origin RSS/sitemap/meta uses a
  5-minute cache (`W138:41-43`; `deploy/origin/metadata-core.mjs:397-445`).
  There is no first-paint settings cache (`W131:90`), so the rail appears after
  account load — reserve space to avoid CLS.
- Sitemap/RSS/canonical are layout-independent (`src/services/blogFeed.js:141-194`;
  `metadata-core.mjs:562-668`). Nav adds no canonical change. The origin
  injects tags only, not nav markup (`metadata-core.mjs:397-445`), so there is
  no SSR/prerender of the rail.
- Custom domains resolve through injected meta (`src/services/blogHost.js:125-163`);
  nav config is host-agnostic.

### Migration

- Additive optional fields require **no version bump**: missing → default
  (`blogSettings.js:561-582`). Keep `version: 1`; bumping to 2 would make
  current clients emit “version must be 1” errors (`:561-562`), although
  `claimed` survives (`:722-728`).
- Existing blogs get `navPosition: 'top'` and no post overrides → byte-identical
  rendering.
- Preserve class names/DOM order so existing demo `.blog-header` CSS keeps
  working.

### Effort, risk, dependencies, tests

| Item | Effort | Risk |
|---|---|---|
| `navPosition` rail from existing nav | S–M | Medium (responsive, owner CSS) |
| Sectioned/ordered nav + editor | M | Medium |
| Per-post read/precedence | S–M | Low–Medium |
| Composer toggle for per-post layout | M | Medium |
| Sticky TOC/active heading | M | Low |

Tests: unit `normalizeBlogSettings` accepts `side`, invalid → `top`; per-post
normalizer ignores bad enums/size; precedence helper; E2E blog host at 1440/390
with axe and no horizontal overflow (`e2e/blog.spec.js:241-246`); demo
regression.

### Product decisions

1. Nav contents: existing links only, or grouped sections/headings?
2. Keep Blog/About/Contact in the rail, or owner links only?
3. Mobile: drawer vs horizontal masthead?
4. Per-post scope: layout + width only, or also hide sidebar/hero?
5. Metadata key: flat `banksia_layout` (matches `banksia_vault`) vs nested?
6. Overrides from curated contributors, or owner posts only?
7. Require a live preview before shipping?

### Recommendation

**Build now.** It is additive, default-off, and has no signing/security surface.

**First safe slice (blog):** add `navPosition: 'top' | 'side'` to
`BLOG_KEYS`/defaults/normalizer and a store getter, default `top`; render the
existing `<nav aria-label="Blog">` as a sticky rail when `side`, with mobile
falling back to the current wrap nav; unit tests, E2E at 1440/390 and axe. No
schema-version bump, no per-post UI yet.

**Later:** sectioned/ordered nav, per-post `banksia_layout` read path +
composer control, hide-sidebar, sticky TOC.
**Non-goal:** custom JavaScript or arbitrary HTML nav (`W86:50-51`),
drag-and-drop page builder, per-post full layout builder.

---

## 6. Locale-prefixed URLs and full i18n routing

Roadmap: W171, W176, W193, W194.
Records: `docs/workstreams/W171-i18n-spike.md`,
`docs/workstreams/W176-i18n-expansion.md`,
`docs/workstreams/W193-ux-seo-perf-reliability-sweep.md`,
`docs/workstreams/W194-technical-hardening-and-polish.md`.

### Current implementation

- **16 locales**, with `htmlLang` mapping in `src/i18n/index.js:11-28`; catalogs
  in `src/i18n/messages/*.js`.
- **Detection:** saved `banksia_locale`, else `navigator.language`
  (`i18n/index.js:94-103`). **Persistence:** `setLocale` writes the same key
  (`:139-149`). **Fallback:** unknown/empty → `en`; `zh-Hant/TW/HK` → `en`
  (`:83-92`). `<html lang>`/`dir=ltr` applied in `applyDocumentLang`
  (`:113-117`; `src/boot/i18n.js:13-16`).
- **URLs never change.** The router uses plain history with no locale segment
  (`src/router/index.js:21-42`); route paths are English-only
  (`src/router/routes.js:23-150`); blog routes likewise
  (`src/router/blogRoutes.js:8-28`). No route-aware locale exists.
- **Translated chrome only.** The contract is explicit: posts stay in the
  author’s language; only interface chrome is translated (`i18n/index.js:1-6`).
  W176 lists locale-aware page metadata and translated document titles as
  follow-up (`W176:71-81`).
- **`<head>` is static + per-page, independent of UI locale.** The shell has
  `<html lang="en">`, canonical `https://banksia.io/`, `hreflang="en"` and
  `x-default` only, `og:locale=en_US` (`index.html:2`, `:7-9`, `:45`). Client
  `setPageMeta` defaults `language='en'` (`src/utils/pageMeta.js:195`, `:210`)
  and emits one self-referential hreflang + `x-default` (`:140-149`, `:228-229`);
  the comment says it describes content language rather than inventing
  translated URLs (`:137-139`).
- Only blog posts pass a real content language from `json_metadata.language`
  (`src/pages/blog/BlogPost.vue:831-838`); all other callers leave `en`. The
  active UI locale is not read by `pageMeta`.
- **Sitemap:** one English URL per route, no `xhtml:link` alternates
  (`scripts/lib/sitemap.mjs:106-121`); route paths are English (`:32-77`).
- **No language negotiation:** nginx handles trailing slashes and legacy
  aliases only (`deploy/nginx/banksia.io.conf:141-148`, `:257-275`,
  `:331-346`); no `Accept-Language` handling was found.
- **Blog hosts:** blog routes are selected by host at router creation
  (`src/router/index.js:16-19`); post URLs are deliberately clean
  (`src/services/blogHost.js:183-204`). Wildcard `*.banksia.io` is the blog
  vhost (`deploy/nginx/banksia.io.conf:914-920`), and locale codes are **not**
  in `RESERVED_BLOG_LABELS` (`src/config/blog.js:71-77`).

### The real deferred gap

1. Localized UI is invisible to search: one URL, so localized pages cannot rank
   or be linked/cited.
2. `hreflang` is semantically weak: it declares content language on a single
   URL, not alternate URLs (`pageMeta.js:137-139`; W194 admits this at
   `W194:78-86`, `:146-147`).
3. Metadata and titles stay English regardless of locale.
4. The sitemap has no locale alternates or locale URLs.
5. Translated *content* is not solved at all: posts remain author-language.
6. Fallback is client-only, so crawlers and no-JS users always get English.

The wishlist “full i18n routing” conflates **translated chrome URLs** with
**translated content**. Only the first is tractable with the current catalogs.

### Architecture options

| Option | SEO | Cache | SW / router | Blog domains | Verdict |
|---|---|---|---|---|---|
| **Path prefix `/es/...`** | Distinct crawlable URLs, clean hreflang clusters, one origin | Distinct cache keys; nginx `$uri` map extends naturally (`banksia.io.conf:75-81`) | One SW scope; optional `:locale` guard + link helper | Conflicts with clean permlink roots; scope to apex | **Recommend** |
| **Subdomain `es.banksia.io`** | Strong but splits signals; needs per-host canonical/sitemap | Separate caches/origins | SW per origin; analytics/cookies split | **Hard collision:** wildcard is the blog vhost; locale codes are not reserved | Reject |
| **No URL change (current)** | Weak: one indexable URL; hreflang cannot express alternates | Simplest | Zero change | Works | Fallback only |

`?lang=es` is worse than a prefix: duplicate-content risk, cache dilution and
canonical ambiguity.

**Recommendation:** path prefix on the apex explorer only, with English staying
at unprefixed paths (or `/en/` as a canonical alias that 301s to the unprefixed
URL). This avoids DNS/cert/tenancy changes, fits the existing nginx and router,
and lets sitemap/prerender enumerate locales.

### Canonical, hreflang, sitemap, negotiation

- **Canonical:** self-referential per locale
  (`https://banksia.io/es/start` canonicalises to itself). English remains
  `https://banksia.io/start`.
- **hreflang:** for each localized page emit all locale alternates plus
  `x-default` → English. Change `setPageMeta` and the origin sidecar from
  `(language, href)` to a full alternate set (`pageMeta.js:128-149`;
  `deploy/origin/metadata-core.mjs:861-868`).
- **Sitemap:** add `xmlns:xhtml` and `xhtml:link rel="alternate" hreflang=…` for
  translated routes only; leave unbounded account/post/block URLs as
  single-canonical (`scripts/lib/sitemap.mjs`).
- **Untranslated content:** do not noindex the English page. Do not create
  locale duplicates until the page/chrome is actually translated. User posts
  keep one canonical and content-language hreflang.
- **Negotiation:** no server auto-redirect for deep links; no bot-targeted
  logic. Optional client-side first-visit `router.replace` once. If server
  negotiation is added, only for `GET /`, respond **302** (not 301) keyed by
  cookie/`Accept-Language`, with `Vary: Accept-Language`, and never redirect a
  request that already has a locale prefix (loop guard). Crawlers get 200
  English/x-default.

### Prerender/SSR implications

The current model is an SPA with per-route HTML shells
(`scripts/lib/prerender-meta.mjs:10-60`) plus a dynamic SSI sidecar (`:219-247`).
Locale prefixes require either:

- **Per-locale shells:** ~40 routes × 16 = ~640 files; build time, deploy
  storage and nginx `try_files`/location coverage grow. **M**.
- **SSR:** real translated body/metadata per request; replaces the static-shell
  architecture. **L**, not justified yet.

Middle path: prerender only high-value landing routes (`/`, `/start`, `/about`,
`/blogs`, `/join`) × locales, and let dynamic routes keep the SSI shell with a
generated hreflang block. **M**, no SSR commitment.

### Custom blog domains and apex

- A blog host selects `blogRoutes` at router creation
  (`src/router/index.js:16-19`); custom domains are enabled by injected meta
  tags (`src/services/blogHost.js:118-164`;
  `deploy/origin/metadata-core.mjs:845-850`).
- Blog post paths are deliberately clean (`/@author/permlink`, owner root,
  `/p/` fallback: `blogHost.js:182-210`). Prefixing them would break canonical
  blog URLs and user-authored content.
- **Rule:** locale prefixes apply to the explorer surface only. Blog hosts and
  custom domains keep current URLs and canonical rules; their chrome can follow
  the stored locale later. Add all locale codes to `RESERVED_BLOG_LABELS` to
  prevent future subdomain collisions (`src/config/blog.js:71-77`).
- Custom-domain origin is read-only with no SW or write API
  (`deploy/nginx/custom-domains.conf:61-86`), which is compatible.

### Migration and fallback

- Existing English URLs are the contract: keep every unprefixed path and legacy
  301 (`banksia.io.conf:257-275`, `:331-346`). Do not 301 English to `/en/`.
- `/es/...` is new; English `x-default` remains unprefixed. If `/en/...` is
  offered, 301 it to the unprefixed URL.
- Store preference (`banksia_locale`) **and** URL; URL wins for shared links,
  storage decides the switcher default. Never redirect a deep link based on
  stored preference.

### Security, performance, effort, tests

- **Security:** locale is presentation, never auth. Do not let a locale cookie
  influence API/payment/signing routes. Keep CSP/HSTS identical across
  prefixes; beware nginx location-level `add_header` inheritance
  (`banksia.io.conf:580-594`).
- **Performance:** prefixes add distinct HTML cache entries, not bundle cost. Do
  not precache all 16 locale shells in the service worker. Preserve HTML
  `no-cache` (`banksia.io.conf:69-81`).
- **Effort:** path prefix + allowlist **M**; full route tree/per-locale
  prerender **L**; subdomain **L/XL**; current **S**.
- **Risk:** medium — nginx route gaps produce 404 shells; hreflang/canonical
  errors; translation quality; custom-domain assumptions.
- **Tests:** extend `tests/unit/i18n.spec.js`, `page-meta.spec.js:92-109`,
  `sitemap.spec.js:93-138`; E2E persistence (`e2e/onboarding.spec.js:60-98`) to
  URL-based switching; extend `scripts/check-seo-surfaces.mjs:60-70` with
  hreflang/canonical/alternate and redirect-loop checks; add blogHost
  reservation tests.

### Product decisions

1. Which locales are launch-quality enough to index (16 × landing routes risks
   thin/duplicate pages)?
2. Is translated chrome-only worth separate indexing, or only content pages?
3. Path prefix vs subdomain (recommendation: prefix), and should `/en/` exist?
4. Auto-detect: silent client switch, banner, or no negotiation?
5. Scope: apex explorer only, or blog/storefront chrome too?
6. Will posts/legal pages ever be translated, and who maintains them?

### Recommendation

**Later.** Do the tiny prerequisite now: reserve locale codes in
`RESERVED_BLOG_LABELS` with a blogHost regression test. Then, after an
indexing/translation decision, add an optional `:locale` segment for a small
allowlist with self-canonical + hreflang/sitemap alternates. Do not rewrite
every route or prerender 16 copies yet.

**Non-goals:** translating user-authored posts/comments; locale subdomains;
auto-redirecting bots/deep links; SSR rewrite.

### First safe slice (i18n)

Reserve the 16 locale codes in `RESERVED_BLOG_LABELS` and add a unit test
proving `es.banksia.io` cannot become a tenant. Then add a link/canonical helper
with a full hreflang set and unit tests, without changing any URL.

---

## Prioritized list

Score = user value × inverse risk × dependency readiness. “Now” means the slice
is safe to ship independently.

| Priority | Workstream | User value | Risk | Dependencies | Call |
|---|---|---|---|---|---|
| 1 | Blog side nav / per-post layout | Medium–High (blog owners, readers) | Low–Medium | None | **Now** |
| 2 | Composer gallery + metadata check | High (creators) | Medium | None (renderer already exists) | **Now** |
| 3 | Shop order integrity / SLA / receipt | Medium (buyers/sellers) | Low | None | **Now** (small) |
| 4 | Vault tier isolation | High if tiers are sold | High | Multi-tier product decision | **Later / prerequisite** |
| 5 | i18n locale URLs | High reach | Medium–High | Translation/indexing decision, nginx/prerender | **Later** |
| 6 | On-chain moderation lists | Niche | High (public, reputational) | Protocol + moderation owner | **Later / optional** |

**Why this order:** 1–3 are additive, reversible and do not touch keys, money
or public metadata semantics. 4 is a correctness prerequisite that should not be
started until the owner commits to selling tiers. 5 is valuable but changes
crawl/cache behaviour and needs a content decision. 6 creates permanent public
data and needs a trust/abuse owner.

**Escrow is not on the list.** It is a non-goal for the MVP; the honest
substitutes are in §4.

## Recommended sequence

1. **Blog `navPosition` slice** — ship first; smallest, safest, visible.
2. **Composer gallery + cross-client metadata check** — next; high creator
   value, no authority change.
3. **Shop order-integrity badge + SLA metadata + receipt export** — small
   hardening on the existing direct-payment model.
4. **Reserve locale codes** (tiny, parallel) — prevents a future subdomain
   collision; no URL change.
5. **Vault per-tier key isolation** — only if multi-tier is a committed
   product; then claims/annual, then encrypted media with a hosting model.
6. **i18n prefixed allowlist** — after the translation/indexing decision.
7. **Moderation list protocol** — only when a moderation owner asks; read-only
   inspect first, broadcast second.

## The one first implementation slice

**Blog side navigation, opt-in, default off.**

Scope:

- Add `navPosition: 'top' | 'side'` to `BLOG_KEYS`, defaults and the normalizer
  (`src/services/blogSettings.js:50-58`, `:504-542`, `:561-582`); default
  `top`; invalid values clamp to `top`. No schema-version bump.
- Expose it through `src/stores/blog.js` and the settings navigation block
  (`src/pages/blogSettings.vue:396-407`, `:1942-2002`).
- In `src/layouts/BlogLayout.vue`, render the existing single
  `<nav aria-label="Blog">` (`:38-56`) as a sticky rail when `side`; keep the
  current wrap nav on mobile (`:371-391`); reserve width to avoid CLS.
- Tests: unit normalizer/defaults; E2E blog host at 1440/390 with axe and no
  horizontal overflow (`e2e/blog.spec.js:241-246`); a demo regression check.
- Explicitly out of scope: per-post override, sectioned nav, drag ordering,
  custom JS/HTML.

Why this slice: additive setting, default preserves current rendering, no key,
payment, URL or metadata-semantic change, and it directly closes one of the two
items W85/W86 deferred.

## Open questions for the owner

1. **Blog nav:** side rail for all blogs (opt-in) or only a curated set? Should
   built-in Blog/About/Contact links move into the rail, and is mobile a drawer
   or a horizontal masthead?
2. **Per-post layout:** is the override owner-only or also contributor posts?
   Layout + width only, or also hide-sidebar/hero?
3. **Composer:** is full WYSIWYG a real requirement, or is “rich insertion +
   preview” enough? Does gallery need a metadata key, or is the marker/image
   sequence acceptable?
4. **Composer analytics:** should per-post analytics be part of the paid
   analytics plan? Does the analytics API expose permlink rows?
5. **Shop:** will Banksia ever act as an escrow agent/arbiter, or only link to
   third-party agents? Are physical goods in scope at all?
6. **Shop reviews:** purchase-bound public reviews, reputation-only, or none?
   What is the moderation/refund/edit policy?
7. **Vault:** is multi-tier committed? If yes, tier isolation ships before any
   tier label. Is the managed relay allowed to hold the archive keyring, or only
   the current period?
8. **Vault media:** who hosts encrypted blobs, what are the quotas/overage
   prices, and who handles DMCA/abuse?
9. **i18n:** which locales are launch-quality enough to index? Prefix or
   subdomain (recommendation: prefix)? Should `/en/` exist, and is there any
   server-side language negotiation?
10. **Moderation:** is there a named moderation owner and a namespace/schema
    owner? Are allow-lists in scope? What k-threshold and default state for
    aggregate signals?

## Documentation follow-ups (non-runtime)

- `docs/workstreams/README.md` still says the next free workstream number is
  W192 while the roadmap says W195; W193/W194 are also missing from the index.
  This brief adds the missing rows and marks W195 as used.
- The roadmap should keep “optional idea” labels distinct from committed
  follow-ups; this brief is the reference for that split.

## Non-goals restated

- No server-side key custody or decryption service.
- No hidden global moderation list, automatic punishment or global downvoter
  leaderboard.
- No shop escrow/buyer-protection guarantee in the MVP; no card/fiat settlement
  or server order database.
- No full WYSIWYG requirement, stored HTML/editor DOM, or third-party GIF search
  without a privacy decision.
- No translated user-authored posts/comments, locale subdomains, bot
  auto-redirects or SSR rewrite.
- No Lightning/Vault/account-creation live smokes in this exploration.
