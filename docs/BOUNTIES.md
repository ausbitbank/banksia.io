# Bounties and paid requests on Banksia

Feasibility, reuse map and a phased design for a demand-side marketplace built
next to the Hive Open Market shop.

Status: **investigation / proposal**. Nothing in this document is shipped.
Last verified against the codebase: 2026-12-03.

---

## 1. Verdict

A bounty board is **feasible and a good fit for the existing shop code**, but it
is **not the shop with a flag flipped**. The shop is a supply-side marketplace:

```text
seller publishes a product  ->  buyer pays the seller
```

A bounty board is demand-side:

```text
requester publishes a job  ->  worker does the job  ->  requester pays the worker
```

The listing, money formatting, tag/community discovery, trust card, payment
queue and order-history plumbing can all be reused. The one thing that cannot be
reused unchanged is the **Hive Open Market purchase contract**, because it
hard-codes the payment direction: the transfer recipient must be the product
post's author (`shopOrders.js`, `orderFromHistoryRow` line ~206). A bounty's
post author is the requester, but the money must go to the worker.

### Recommended shape

- A bounty is an ordinary Hive post with **`content_type: "bounty"`**, a sibling
  of HOM's `content_type: "product"`, not a product with a hidden flag.
- Reuse HOM's `currency` / price rules, `tags`, status rendering, chain-first
  listing, tag/community feeds and the payment queue.
- Use a canonical discovery tag (`bounties`) and an optional community filter.
- Ship a **read-only board + direct payout** first. Add **native Hive escrow**
  as the trust layer in a second phase.
- Never route a bounty through `content_type: "product"`, the HOM market-api or
  the existing `/pay?product=` flow. Those would advertise a "product" whose
  "buy" button pays the requester.

---

## 2. What "opposite direction" maps to

| Shop concept | Bounty equivalent | Reusable? |
| --- | --- | --- |
| Seller posts a product | Requester posts a bounty | Shape, not semantics |
| `content_type: "product"` | `content_type: "bounty"` | New parser; same idea |
| `currency` + `price` | `currency` + `reward` | Money validation yes |
| `status` 1/2/3 (available/inactive/out of stock) | `open` / `assigned` / `completed` / `cancelled` (+ derived `expired`) | Status UI patterns yes |
| Tags + featured list | `bounties` tag + optional community | Listing pipeline yes |
| Product detail page | Bounty detail page | Layout, trust card yes |
| Cart + checkout | No cart; assign worker + payout | Payment queue only |
| Buyer pays seller | Requester pays worker | **No, direction is inverted** |
| Purchase memo `{product, quantity}` | Bounty memo `{bounty, worker}` | Parser pattern yes |
| `/orders` purchases/sales | Bounties posted/earned | Additive parser change |
| market-api discovery | No indexer; bridge tag/community feed | **No** |
| No escrow | **Escrow strongly recommended** | Hive native escrow |

The closest existing mental model is: **a bounty is a product post whose
"buyer" is the author and whose "seller" is chosen later.** That inversion is
exactly why the HOM memo cannot be reused.

---

## 3. What reuses cleanly

These are real, low-risk reuse points, not aspirational:

1. **Chain-first listing primitives** — `fetchRankedPosts`, `fetchAccountPosts`,
   `fetchPostContent`, the opaque cursor pattern, dedupe, page exhaustion and
   the "one bad row does not break the page" behaviour in
   `src/services/hiveMarket.js`.
2. **Tag/community feeds** — `fetchRankedPosts({ sort: 'created', tag })`
   already accepts a normal tag or a community id (`hive-123`). The blog store
   uses the same call for community sources (`src/stores/blog.js`).
3. **Metadata parsing** — `postMetadata`, `blogPostImage`, `productImages`,
   `stripMarkdownLinks` / `stripMarkdownImages`, and the defensive
   "skip malformed rows" convention.
4. **Money formatting and bounds** — `formatProductAmount`,
   `SHOP_MAX_PRODUCT_PRICE`, the three-decimal rule, the supported HIVE/HBD
   tickers and the per-ticker sorting rule.
5. **Authoring pattern** — `productDraft.js` is a pure validate/build module;
   a `bountyDraft.js` can mirror it. The composer's Product panel is a good
   template for a Bounty panel.
6. **Payment queue** — `$hiveStore.addToQueue([...])`, `queueAuthority`,
   `hiveTx.normalizeOperation`, exact-operation preview and wallet approval.
   A direct payout is still just a `transfer`.
7. **Trust card** — `buildSellerTrust` is really an account-trust builder;
   reuse it for requester/worker signals (account age, reputation, posts,
   edits).
8. **UI primitives** — `Render`, `BlogImage`, `ShareMenu`, `setPageMeta`,
   skeletons, card layouts, tag chips, keyboard/reduced-motion patterns.
9. **Moderation and post policy** — bounties are normal posts, so existing
   hidden/muted/moderation rules apply.
10. **Orders read path** — `get_account_history` pagination and
    `collectOrders`; only the memo classifier needs a new branch.

---

## 4. Where the shop model breaks

### 4.1 The HOM payment invariant

HOM's purchase memo is:

```json
{ "product": "author/permlink", "quantity": 1 }
```

`orderFromHistoryRow` enforces:

```js
if (parsedMemo.product.author !== to) return null
```

That is correct for a shop: the recipient is the seller and the product author.
For a bounty, the author is the requester and the recipient is the worker. A
`{product, quantity}` memo would either be dropped by Banksia's order reader or,
worse, a generic HOM client would let a "buyer" pay the requester and call it a
purchase.

### 4.2 `normalizeProduct` only accepts `content_type: "product"`

`src/services/hiveMarket.js` line ~115 rejects every other content type. Setting
`shop.source = "tag"` and `shop.tag = "bounties"` in blog settings **will not
show bounties**; it calls `listProducts`, which filters by the product parser.
The shop tag regex would accept the string, so this is an easy trap.

### 4.3 market-api only indexes products

`https://market-api.hivehub.dev/products` is the HOM indexer. It indexes
`content_type = 'product'`. A `bounty` post will not appear there. Discovery must
use bridge tag/community feeds (or a future independent index). That is
acceptable for a board, but it is a real difference from the shop's global
fallback.

### 4.4 The shop UX is seller-centric

"Price", "Sold by", "Buy", "Add to cart", "You bought this", "Purchases/Sales"
all assume the post author is the seller. A bounty needs:

- "Reward" not "price"
- "Requested by" not "sold by"
- "Claim / offer to help" not "buy"
- "Worker" and "requester" roles
- "Bounties posted" and "Bounties earned" in orders
- A trust warning aimed at the **worker**, not the buyer

### 4.5 There is no worker-side protection

The shop's honest warning is "the buyer pays first and has no protection". A
bounty reverses the risk: **the worker does the work first and may not be paid**.
The existing no-escrow copy is not sufficient; it would need to be rewritten for
the worker's risk. This is the central product problem, not a UI detail.

---

## 5. Recommended protocol

### 5.1 Content type

Use a **separate, versioned content type**:

```json
{
  "content_type": "bounty",
  "version": 0.1,
  "currency": "HIVE:HBD",
  "reward": 25,
  "status": "open",
  "assignee": "",
  "deadline": "2026-12-31T23:59:59Z",
  "tags": ["bounties", "design", "logos"]
}
```

Why separate:

- Other HOM clients ignore unknown content types, so a bounty is just a normal
  post to them (safe).
- The HOM indexer will not list it as a product, so nobody can accidentally
  "buy" a bounty and pay the requester.
- Banksia's parser can be strict and bounty-specific without weakening the
  product contract.
- The post title and body remain the human-readable bounty description; only
  the structured fields live in `json_metadata`.

Do **not** use `content_type: "product"` plus a `banksia.bounty` block. It looks
convenient, but it leaks bounties into every HOM client and the market-api,
where the "buy" direction is wrong. If HOM ever standardises a request/demand
type, Banksia can read that too; until then, a sibling type is the honest choice.

### 5.2 Field rules

| Field | Rule |
| --- | --- |
| `content_type` | exactly `bounty` |
| `version` | numeric, currently `0.1` |
| `currency` | `HIVE:HBD` or `HIVE:HIVE` |
| `reward` | numeric, > 0, at most 3 decimals, within the shared price ceiling |
| `status` | `open`, `assigned`, `completed`, `cancelled` |
| `assignee` | valid Hive account, empty unless assigned/completed |
| `deadline` | optional ISO 8601 timestamp; past deadlines render as expired |
| `tags` | discovery tags, must include `bounties`, max 6, sanitized |

Status notes:

- `expired` is **derived** from `deadline` and `status`, not stored. A client
  should never trust a stale `expired` flag on chain.
- `assigned` means the requester selected a worker. It does not prove the worker
  accepted; a comment thread or an escrow approval is the stronger signal.
- `completed` is the requester's claim. The real proof is a matching payout in
  public history. Show both; do not silently treat metadata as payment proof.
- Only the post author can edit status/assignee, because only the author can
  sign a `comment` edit. That is the authority model, and it is enough.

### 5.3 Claims and assignment without a new protocol

Start with **comments** for offers:

1. Worker replies to the bounty post with their offer/claim.
2. Requester replies and/or edits the bounty to
   `status: "assigned"` + `assignee: "worker"`.
3. Worker delivers (link, comment, file, etc.).
4. Requester pays the worker (direct or escrow) and edits the bounty to
   `status: "completed"`.

This avoids a half-designed `custom_json` protocol. Comments are already
indexed, rendered, moderated and notified. The authoritative state stays in the
bounty post metadata; comments are coordination. If structured claims become
necessary later, add a versioned `banksia.bounty.claim` custom_json as an
**additional** index, not a replacement for comments.

### 5.4 Payout memo

Direct payout:

```json
{ "bounty": "requester/permlink", "worker": "worker" }
```

Validation:

- `bounty` parses to a valid account/permlink.
- `worker` is a valid Hive account and equals the transfer recipient (`to`).
- The transfer sender (`from`) equals the bounty author, unless a future
  sponsor/escrow model explicitly allows otherwise.
- The amount is taken from the transfer, never from the memo or the URL.
- The bounty post is re-read before queuing; its reward, currency and status
  must still be valid.

A stricter parser prevents a random transfer with a copied memo from being
displayed as a bounty payout. The requester's own transfer is the signature.

### 5.5 Escrow memo

For native escrow, the `escrow_transfer.json_meta` string can carry:

```json
{
  "protocol": "banksia.bounty",
  "version": 1,
  "bounty": "requester/permlink",
  "worker": "worker"
}
```

The escrow's `to` is the worker, `agent` is the named arbiter, and the amount is
the reward plus the agent fee. `escrow_release` has no memo, so attribution comes
from the escrow record (`from` + `escrow_id`) and its `json_meta`. Store the
`escrow_id` in the bounty metadata after funding so the board can read it
without scanning all history.

---

## 6. Discovery: tag + community

### 6.1 Canonical tag

Use `bounties` as the required discovery tag. The composer should prepend it to
the metadata tags automatically and show it as a locked chip:

```json
"tags": ["bounties", "design", "logos"]
```

The post's `parent_permlink` remains the community/category chosen in the
composer. If the user posts into a community, the post's `category` /
`community` is that `hive-XXXXXX`; the metadata tag still makes it discoverable
by the `bounties` feed.

### 6.2 Community filter

Support an optional community filter:

- **All bounties** — bridge `get_ranked_posts` with `tag: "bounties"`.
- **Community bounties** — bridge `get_ranked_posts` with `tag: "hive-XXXXXX"`,
  then keep only normalized bounties whose `post.community` or `post.category`
  matches the community and whose metadata tags include `bounties`.
- **Both** — use the community feed and filter by the metadata tag. This is the
  safest way to combine a tag and a community with one feed call.

`bridge.get_ranked_posts` accepts only one `tag`, so combining both must be a
client-side filter. `collectChain` already has the right shape: walk raw pages,
advance the cursor on every row, normalize and filter, stop at `need` or
`MAX_CHAIN_PAGES`. A community feed with many non-bounty posts may need more
pages; the cursor makes that safe.

Do not hard-code a Banksia-owned community. Make the canonical community a
configuration value (or a UI choice) so the community's own moderators control
membership and policy. The tag is the neutral fallback.

### 6.3 No market-api

`market-api` only exposes products. A bounty board must not call it. The honest
consequences:

- No global product-style discovery API; the board depends on bridge tag and
  community feeds.
- Pagination is feed-based, not offset-based.
- A future independent read-only index (HAFSQL/HiveSQL or a Banksia edge
  snapshot) could improve discovery without changing the on-chain format.

### 6.4 Spam and moderation

A public board will be spammed. Mitigations that fit the existing app:

- Require `bounties` in metadata tags; reject malformed/unversioned posts.
- Filter by status, deadline, reward and recency.
- Show requester trust signals; sort by newest by default.
- Reuse local hide/mute and the community's moderation.
- Do not silently hide low-reputation accounts; show the inputs and let the
  reader decide, consistent with W92 seller trust.
- Keep PII out of metadata and the post body; use comments or encrypted memos
  for delivery details.

---

## 7. Payment and trust

### 7.1 Phase 1 — direct, unfunded

The requester pays the worker after delivery with a normal `transfer`.

- Pros: no custody, no agent, no new chain operations, ships quickly.
- Cons: the worker has no guarantee. A requester can refuse to pay.
- UI must say this plainly: **"Unfunded bounty. The requester pays after you
  deliver. Banksia cannot force payment."**
- The board can still be useful for low-value, reputation-backed work.

This mirrors the shop's direct model, but the risk lands on the worker. Do not
copy the shop's "buyer beware" copy without reversing it.

### 7.2 Phase 2 — native Hive escrow (recommended trust layer)

Hive already has escrow operations:

```text
escrow_transfer, escrow_approve, escrow_release, escrow_dispute
```

Flow:

1. Requester posts a bounty (`open`).
2. Worker offers in comments.
3. Requester assigns the worker (`assigned`, `assignee`).
4. Requester queues `escrow_transfer` with `to = worker`, a named `agent`,
   `json_meta` containing the bounty ref, a ratification deadline and an escrow
   expiration. The reward and agent fee are shown before signing.
5. Worker queues `escrow_approve`; once both parties approve, the funds are
   locked and visible.
6. Worker delivers.
7. Requester releases with `escrow_release`; after a dispute, the agent releases.
8. If there is a dispute, either party opens `escrow_dispute`; the agent
   decides. If approval/ratification never happens, the escrow expires and the
   funds return.

Why this fits Banksia:

- No Banksia custody. The chain holds the funds.
- The worker can see "Escrow funded" before starting.
- The requester is protected against non-delivery by the dispute path.
- `queueAuthority` already lists the escrow operations as active-key
  operations, and `hiveTx.normalizeOperation` already normalizes escrow dates.
  The missing pieces are the builders, a read path
  (`condenser_api.get_escrow` by id, `database_api.find_escrows` /
  `list_escrows` by account), the UI and the order/status tracking.

Risks:

- Agent trust, fee, arbitration capacity and deadline UX are real.
- Escrow does not judge quality by itself; it only enforces the release rules.
- Banksia should **not** be the default agent. Let the requester name an agent
  (a community moderator or a known arbiter) and show the fee.
- A worker must approve the escrow; an unresponsive worker can stall the bounty
  until expiration. Show that state clearly.

### 7.3 What not to claim

- Do not call an unfunded bounty "protected".
- Do not call `status: "completed"` proof of payment; verify the transfer.
- Do not present escrow as automatic buyer/seller protection. It is an
  agent-mediated release mechanism.
- Do not hold funds in a Banksia account. That would be custody.

---

## 8. Orders integration

`src/services/shopOrders.js` currently classifies product memos into
`purchases` and `sales`. Add a bounty branch rather than overloading those:

```js
export function parseBountyMemo (memo) {
  // { bounty: "author/permlink", worker: "worker" }
}
```

`orderFromHistoryRow` should:

1. Try `parsePurchaseMemo` first (existing behaviour, unchanged).
2. Otherwise try `parseBountyMemo`.
3. For a bounty memo, require `to === worker` and `from === bounty.author`.
4. Return `kind: 'bounty-payout'` with `direction: 'out'` for the requester and
   `'in'` for the worker.

`collectOrders` can add:

```js
return { purchases, sales, bountyPayouts, bountyEarnings }
```

Existing callers destructure `{ purchases, sales }`, so extra keys are safe.
`/orders` gets two new tabs or sections:

- **Bounties posted** — outgoing payouts, with the bounty title, worker, amount,
  date and txid.
- **Bounties earned** — incoming payouts, with the requester, amount and date.

If a bounty is `completed` but no matching payout is in the history window, show
"No payout found in recent history" rather than implying payment. The history
window is already documented as bounded.

Escrow tracking is a later addition: `escrow_transfer` / `escrow_release` rows
are not product purchases and should not be forced into the existing
purchases/sales shape.

---

## 9. UI surfaces

### 9.1 Apex

| Route | Purpose |
| --- | --- |
| `/bounties` | Open board: search, status, tag chips, optional community, sort by newest/reward, load more |
| `/bounties/@:author/:permlink` | Bounty detail: reward, requester, deadline, status, assignee, requirements, offers (comments), payout/escrow actions |
| `/compose?bounty=1` or a Bounty mode | Author a bounty with the same composer |
| `/orders` | Add "Bounties posted" and "Bounties earned" |

The board should feel like the shop catalogue, not a generic forum:

- Card: reward, title, requester, deadline/status, tags, "View bounty".
- Reward sorting groups HBD and HIVE separately, exactly like the shop's price
  sort. Do not compare raw amounts across tickers.
- Detail CTA: "Offer to help" (comment), "Assign worker" and "Pay worker"
  (requester only), "Fund with escrow" (Phase 2, requester only).
- A prominent, role-aware warning: worker risk for unfunded bounties, requester
  risk for escrow.

### 9.2 Composer

Add a **Bounty** mode next to Product, not a second meaning for Product:

- Reward + currency.
- Status (`open` by default).
- Deadline (optional).
- Tags, with `bounties` locked/prepended.
- Community/category, using the existing destination picker.
- Requirements/acceptance criteria (body text; keep metadata small).
- Preview card and validation, mirroring the Product panel.
- Edit mode reads and rebuilds bounty metadata; turning Bounty mode off removes
  the bounty keys, just as turning Product mode off removes product keys.

### 9.3 Blog host (optional, later)

A blog owner could show a bounty board for a chosen community/tag. That needs:

- A `bounty` section in blog settings (enabled, title, description, community,
  tag).
- A `bounties` route in `src/router/blogRoutes.js`.
- `POST /bounties` handling in `deploy/origin/metadata-core.mjs`, sitemap
  entries, and `bounties` in `BLOG_ROUTE_SLUGS` (`src/services/blogHost.js`) so a
  post with permlink `bounties` uses the `/p/` fallback.
- The same reserved-label discipline used for `shop` / `portfolio`.

Start apex-only. A blog-host board multiplies the surface area (metadata, nav,
sitemap, route collisions) before the core flow is proven.

### 9.4 Navigation

Add a "Bounties" link to the main nav and footer. This touches the i18n message
files (`src/i18n/messages/*.js`); add the key to every locale or use the
existing English fallback pattern.

---

## 10. SEO and structured data

The shop's `Product`/`Offer` JSON-LD is wrong for a bounty: the requester is not
selling the service, and `price` is a reward, not a sale price.

Recommended:

- Board: `CollectionPage` + `ItemList` of `WebPage`/`Demand` entries.
- Detail: `WebPage` with `about` a `Demand` (or `Service` + `Demand`), a
  `priceSpecification` for the reward, and `validThrough` for the deadline.
- Do **not** emit `Product`/`Offer`; it would misrepresent the direction and may
  confuse search/merchant tooling.
- Treat `Demand` as an experiment; schema.org support in search engines is not
  guaranteed. The honest baseline is a clear page title/description and a
  collection page.

For the apex, `setPageMeta` covers client-side metadata. If social crawlers need
a server-rendered shell, add a prerender/metadata route for `/bounties` later.
For a blog-host board, add the metadata-core branch and sitemap entries.

---

## 11. Security, privacy and threat model

| Threat | Impact | Defence |
| --- | --- | --- |
| Fake requester | Worker does work for an impostor | Show the post author as requester; trust card; no URL-supplied identity |
| Requester refuses to pay | Worker loses labour | Escrow option; requester trust signals; explicit unfunded warning |
| Worker takes work and disappears | Requester loses time, escrow can refund via agent | Assignment + escrow expiration/dispute |
| Fake payout memo | A random transfer looks like a bounty payout | Require `from === bounty.author` and `to === worker`; re-read the bounty post |
| Malicious status edit | "Completed" without payment | Verify payout in history; show status and proof separately |
| Phishing link | Crafted URL changes recipient/amount | Derive amount/recipient from the bounty post + signed assignee; exact-operation preview |
| PII leak | Address/contact written to public metadata | Keep requirements public; use encrypted memo or off-platform handoff for PII |
| Spam/flooding | Board unusable | Required tag, status/deadline filters, trust signals, local hide/mute, community moderation |
| Cross-currency confusion | 3 HIVE shown as cheaper than 5 HBD | Group by ticker; never convert silently |
| Duplicate/self bounty | Noise, fake reputation | Allow but label; filter by self-assignment in the UI |
| Escrow agent collusion | Dispute outcome unfair | Named agent, visible fee, reputation; no Banksia default agent |
| Indexer absence | Bounties missing from board | Bridge tag/community feeds; future independent index; no false "empty" on errors |

Privacy notes:

- Bounty posts and payout memos are public chain data. Do not put contact
  details, addresses or private deliverables in metadata.
- The existing wallet queue already requires explicit approval and never
  auto-broadcasts. Keep that for payouts and escrow.
- The blog host remains read-only.

---

## 12. Phased implementation plan

### Phase 0 — Spec and fixtures (1-2 days)

- Finalise the metadata schema, status model and memo.
- Add fixture posts for valid/invalid bounties.
- Decide the canonical tag (`bounties`) and whether a community is configured.

### Phase 1 — Read-only board + authoring (approx. 1-2 weeks)

**Services**

- `src/services/bounties.js`
  - `normalizeBounty(post)` — strict parser, shared money validation.
  - `listBounties({ tag, community, author, status, cursor, limit })` — reuse
    the chain paging/cursor pattern; no market-api.
  - `bountyMemo`, `parseBountyMemo`, `buildBountyPayoutOperation`.
  - `bountyKey`, `bountyPath`, `formatBountyStatus`, `bountyJsonLd` (if used).
- `src/services/bountyDraft.js`
  - `defaultBountyFields`, `normalizeBountyFields`, `buildBountyMetadata`,
    `validateBountyFields`, `readBountyFieldsFromMetadata`.
- `src/services/hiveMarket.js`
  - Extract a generic chain-listing helper (`normalize` callback + optional
    discovery mode) so `listProducts` and `listBounties` share paging. Keep
    product behaviour and tests unchanged.
  - Do **not** teach `normalizeProduct` about bounties.

**UI**

- `src/components/bounty/BountyFields.vue` — composer panel.
- `src/components/bounty/BountyCard.vue` — board/detail card.
- `src/pages/bounties.vue` — board.
- `src/pages/bounty.vue` — detail.
- `src/pages/compose.vue` — Bounty mode, validation, preview, edit round-trip.
- `src/router/routes.js` — `/bounties` and detail routes.
- `src/layouts/MainLayout.vue` + i18n — nav/footer link.

**Deploy/SEO**

- Apex page metadata via `setPageMeta`; add a prerender/shell entry if needed.
- If a blog-host board is included, update `blogRoutes.js`,
  `metadata-core.mjs`, sitemap, `blogHost.js` and reserved labels.

**Tests**

- `tests/unit/bounties.spec.js` — parser, listing/pagination, tag+community
  filtering, chain failure, malformed rows, memo/payout.
- `tests/unit/bounty-draft.spec.js` — authoring validation and metadata.
- `tests/unit/hive-market.spec.js` — ensure the generic listing refactor did
  not change product behaviour.
- E2E: board renders, search/filter, detail, composer publish (mock), axe at
  1440 and 390.

### Phase 2 — Direct payout + orders (approx. 3-5 days)

- Bounty detail payout action for the requester: choose the assignee/worker,
  re-read the bounty, show the exact amount and memo, queue a `transfer`.
- `shopOrders.js` bounty memo parser and `collectOrders` additions.
- `/orders` tabs/sections for posted and earned bounties.
- Tests: order classifier, no regression to purchases/sales, payout operation,
  E2E payout and earnings.
- Add regression tests that `/pay?product=` and the cart reject bounty posts
  (they are not products). A bounty must never be payable through the shop
  flow; `normalizeProduct` already rejects other content types, so lock that
  behaviour down.

### Phase 3 — Escrow-backed bounties (approx. 2-3 weeks)

- `escrow_transfer` / `escrow_approve` / `escrow_release` / `escrow_dispute`
  builders, using the shared queue and exact preview.
- A read path for escrow (`condenser_api.get_escrow` and
  `database_api.find_escrows` / `list_escrows`); store `escrow_id` in bounty
  metadata after funding, or match the escrow `json_meta` by requester.
- "Escrow funded" / "Awaiting worker approval" / "Disputed" states.
- Agent selection and fee display; no Banksia default agent.
- `/orders` and bounty detail tracking; expiration handling.
- Tests: operation builders, escrow state parsing, dispute/release flows,
  no-custody invariants.

### Phase 4 — Claims, reputation and notifications (optional)

- Structured `banksia.bounty.claim` / `assign` custom_json only if comments are
  insufficient.
- Completed-bounty counts derived from verified payouts, not self-reported
  metadata.
- Notifications for new offers, assignment, payment and disputes.
- A worker profile surface with earned bounties and requester feedback.

---

## 13. Effort and decision points

| Scope | Rough effort | Risk |
| --- | --- | --- |
| Phase 1 read-only board + authoring | 1-2 weeks | Medium (listing refactor, composer mode) |
| Phase 2 direct payout + orders | 3-5 days | Low-medium (memo/order parser) |
| Phase 3 escrow | 2-3 weeks | High (new ops, disputes, UX, trust) |
| Phase 4 claims/reputation | 1-2 weeks | Medium (protocol design) |

Decisions needed before building:

1. **Content type** — distinct `bounty` (recommended) or a HOM product with a
   namespaced block (not recommended; leaks into HOM and wrong payment
   direction).
2. **Trust model** — direct-first with warnings (recommended) or escrow-first
   (slower, safer for workers).
3. **Discovery** — tag-only, tag + optional community (recommended), or a
   Banksia-owned canonical community (avoid owning moderation).
4. **Claims** — comments first (recommended) or a new custom_json protocol.
5. **Surface** — apex-only first (recommended) or apex + blog host.
6. **Definition** — jobs/tasks with a reward and a completion condition. Do not
   mix in generic "for sale" posts; those belong in the shop.

---

## 14. Alternatives considered

### 14.1 Use `content_type: "product"` for bounties

Rejected. It would make bounties appear in HOM clients and the market-api, where
"buy" pays the post author (the requester), not the worker. It also breaks
`orderFromHistoryRow` and the product status semantics. The convenience is not
worth a wrong payment path.

### 14.2 Use the existing shop as a service catalogue

A worker can already publish a `content_type: "product"` service listing with a
`services` tag. That is a supply-side catalogue: a worker advertises a rate, and
a requester buys it. It solves "find someone who offers X", not "advertise a job
I want done". It is a valid complement, not a substitute for a bounty board.

### 14.3 Use comments on a pinned "Bounties" post

Rejected for the primary flow. Comments are harder to discover, edit, filter
and structure; a bounty needs a title, reward, status, deadline and tags. A
comment could still be the offer/claim mechanism on a bounty post.

### 14.4 Server-side bounty database

Rejected for the MVP, consistent with the shop's no-order-database stance. The
chain post is the listing; public history is the payment proof. A server-side
index could be added later for discovery only, with no custody and no private
data.

### 14.5 Banksia-operated escrow agent

Rejected as a default. It would make Banksia a custodian/arbiter and a single
point of failure. Let requesters name an agent; Banksia can provide the UI and
the operation builders without holding funds.

---

## 15. Open questions

1. Is the canonical discovery unit the `bounties` tag, a community, or both?
   Who moderates the community, and what happens when it is unavailable?
2. Should an unfunded bounty be allowed at all, or should the board require
   escrow before listing? Requiring escrow is safer but adds friction and
   depends on a worker being known before funding.
3. How should a worker's reputation be computed without a server? Verified
   payouts plus account trust signals are the honest baseline; self-reported
   completions are not enough.
4. Should the requester be able to change the reward after offers arrive? If
   yes, the detail page must show the change history (`last_update`) and the
   payout UI must re-read the post.
5. How do refunds/disputes map to order history when escrow is used?
6. Is a `Demand`-based JSON-LD worth shipping, or is a plain `CollectionPage`
   less misleading?
7. Do we need a dedicated indexer for bounties at scale, or are bridge tag and
   community feeds enough for the first year?

---

## 16. Recommendation

Build it, but build it in the right order:

1. **Ship the read-only board and composer first.** It validates demand and
   gives people a place to post and discuss jobs without touching money.
2. **Add direct payout and order visibility next.** This makes the board
   operational with the same no-custody model as the shop, while stating the
   worker risk honestly.
3. **Add native Hive escrow as the trust differentiator.** This is the feature
   that makes bounties credible for workers and distinguishes Banksia from a
   plain classifieds page. It is also the largest and riskiest phase; do not
   pretend it is a small extension.
4. **Keep the protocol honest.** A bounty is a sibling of a product, not a
   product. Use `content_type: "bounty"`, a `bounties` tag, a separate payout
   memo and a separate order classifier. The reusable parts are the chain
   reads, money rules, UI patterns and queue — not HOM's purchase contract.

The shortest credible MVP is **Phase 1 + Phase 2**: a global, tag/community
board where requesters post jobs and pay workers directly, with the exact
operation preview and public payment history. Escrow is the natural Phase 3,
and it is the point where the system becomes genuinely safe for workers.
