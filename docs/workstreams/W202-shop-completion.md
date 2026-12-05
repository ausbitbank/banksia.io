# W202 — Shop completion: correctness, discovery, seller tools and reviews

Date: 2026-12-05
Status: implemented and verified locally

## Scope

A completion pass over the Hive Open Market shop after the W140/W169 polish work.
The trust model is unchanged: chain is authoritative for money, the blog host
stays read-only, every payment is queued for wallet review, and there is no
server-side order database.

The pass covers:

1. Correct recurring-transfer scheduling and order history.
2. A canonical cart/checkout loop with idempotent queueing.
3. Catalogue-wide discovery, shareable filters and multi-tag/co-author sources.
4. Seller dashboard, receipts, exports and reminders.
5. Versioned protocol schemas and an opt-in purchase-bound review extension.

## P0 — money correctness

- Recurring transfers now derive executions from the recurrence and enforce
  Hive's rules: at least 2 payments and at most 730 days of lifetime.
- `fill_recurrent_transfer` operations are the actual recurring payments;
  `recurrent_transfer` is a plan and `failed_recurrent_transfer` is a failed
  renewal. Order history reflects that distinction.
- Checkout uses the exact queued operation memo, including namespaced
  entitlement memos.
- Queueing removes the queued lines and query handoff so a reload cannot queue
  the same payment twice.
- External HOM memos with quantities above Banksia's local 99-item cart cap are
  still readable as orders.

## P1 — buyer loop

- Cart handoff merges quantities and removes the replayable query.
- Totals only include payable, non-membership lines.
- Seller age/reputation context is shown at checkout.
- The “You bought this” badge requires a payment that covers the product price
  and currency.
- Self-purchases are refused.

## P2 — discovery

- Account, co-author, tag and search listings query the HOM market API for
  candidates and re-read every product from chain for money.
- Search and tag filters work across the catalogue, not only the loaded page.
- Filters are stored in the URL.
- Multiple shop tags and co-author sources are supported.
- Sold-out products are hidden by default unless the shop explicitly enables
  them.
- Catalogue cards can add a product to the local cart.

## P3 — seller lifecycle

- `/seller` lists the signed-in account's products with status, price, edit and
  view actions, plus recent sales totals per currency.
- `/orders` adds per-order receipts, CSV export, calendar reminders for
  subscriptions, failed-renewal visibility and virtual-operation block links.
- Product pages show owner edit/manage links.

## P4 — maintainability

- Shared cart-line helpers live in `src/services/shopItems.js`.
- Shared recurrence/commitment formatting lives in `src/services/shopFormat.js`.
- Shared history reads live in `src/services/shopHistory.js`.
- Receipts, CSV and calendar files live in `shopReceipts.js` and
  `shopReminders.js`.
- Regression tests cover recurring fills/failures, schedule bounds, external
  quantities, cart merging, receipt escaping, review verification and discovery
  filters.

## P5 — protocol stewardship

- JSON Schemas document the HOM product, purchase memo and Banksia namespaced
  extensions under `docs/schemas/`.
- Purchase-bound reviews are an opt-in Banksia extension: a normal Hive reply
  carries a `banksia_review` block naming the purchase transaction. Clients
  verify the reviewer against public history before showing “Verified purchase”.
  The blog host only reads reviews; writing happens on the apex `/review` page.
- Shipping metadata is documented as an optional namespaced contract. Banksia
  does not yet calculate shipping or accept card/fiat checkout; escrow remains a
  non-goal until an arbiter/agent model is designed.

## Components

| Area | Files |
| --- | --- |
| Schedule and order semantics | `src/services/shopCart.js`, `src/services/shopOrders.js` |
| Shared shop helpers | `src/services/shopItems.js`, `shopFormat.js`, `shopHistory.js`, `shopReceipts.js`, `shopReminders.js` |
| Buyer loop | `src/stores/cart.js`, `src/pages/cart.vue`, `src/pages/checkout.vue` |
| Discovery | `src/services/hiveMarket.js`, `src/pages/blog/BlogShop.vue`, `src/services/blogSettings.js`, `src/pages/blogSettings.vue` |
| Seller/orders | `src/pages/seller.vue`, `src/pages/orders.vue`, `src/pages/blog/BlogProduct.vue` |
| Reviews | `src/services/shopReviews.js`, `src/components/shop/ShopReviews.vue`, `src/pages/shopReview.vue` |
| Protocol docs | `docs/schemas/*` |

## Authority and privacy

- No signing or broadcasting authority changes. Every payment and review is
  queued for wallet approval.
- Reviews are public replies; the UI warns against including private data.
- No server-side order, receipt or review database was added.
- Blog hosts remain read-only.
- Receipts, CSV and calendar files are generated locally.

## Verification

Local, 2026-12-05:

- `bun run test` — **402 files / 3,752 tests** passing.
- Targeted shop suites (`hive-market`, `blog-shop`, `blog-settings`,
  `shop-cart`, `shop-orders`, `cart-page`, `checkout-page`, `shop-membership`,
  `shop-seller`, `shop-reviews`, `shop-receipts`, `shop-history`, `shop-format`,
  `product-draft`) — **206 tests** passing.
- `bun run lint` — ESLint, theme tokens and ARIA checks pass. The only warning is
  the pre-existing unused `mid` parameter in `src/services/market.js`.
- `bun run build` — succeeded. Build id
  `20261205T144425Z-8cb292a78c3b`.
- `node scripts/e2e-run.mjs --config=playwright.functional.config.js
  e2e/blog.spec.js` — **39 checks passed**, including shop search/tag filters,
  product detail, cart, checkout queueing, orders, seller dashboard and review
  recovery.

## Remaining

- Escrow, shipping calculation, fiat/card checkout and dispute protection remain
  non-goals.
- The market API is still a centralized discovery source; chain remains the
  authority for price, seller and memo.
- Order history is still bounded to the most recent 3,000 rows.
- Review aggregation is client-side and bounded to the product reply list;
  clients verify the purchases they can read.
