# W140 — Hive Open Market shop polish

Date: 2026-12-01
Status: implemented and verified locally

## Scope

A reliability and usability pass over the existing W87/W88 shop. The trust model
does not change: the blog stays read-only, checkout still queues exact direct
transfers, and no server-side order database is introduced.

The pass covers five areas:

1. Authoring and chain parsing agree on price and recurrence bounds.
2. One-time products no longer advertise a subscription recurrence.
3. A chain outage is an error, not an empty shop.
4. Checkout can recover from stale or unavailable lines and works from the local
   cart without a handoff query.
5. Cart, catalogue and product detail stop showing misleading money and
   purchase state.

## Fixes

### Product money and recurrence

- The HOM recurrence window (24–8760 hours) is defined once in
  `src/config/blog.js` and used by authoring, the chain parser and the composer.
  A recurring product outside that window is rejected instead of being silently
  downgraded to a one-time transfer. This matches the indexer and prevents a
  buyer paying for an offer HOM itself would not list.
- The product price ceiling is shared by authoring and `normalizeProduct`.
  A seller can no longer publish a product that the shop and checkout will
  refuse as unsafe.
- `buildProductMetadata()` omits `subscription_recurrence` when the product is
  one-time, as the W88 design intended. It no longer writes a `0` that another
  client could read as a malformed subscription.

### Listing reliability

- `listProducts()` now lets a chain read failure reach the page. Previously a
  node failure was swallowed and the shop rendered “No products yet”.
- A post is still skipped when one row is malformed; only a transport/API
  failure becomes an error.

### Cart and checkout

- A direct visit to `/checkout` uses the local cart. An explicit `items` query
  still wins, so a blog-host handoff is never overwritten by apex storage.
- `validateCheckout()` returns an `invalid` list alongside its messages.
  Checkout can now remove unavailable lines in one action instead of asking the
  buyer to go back to the cart and guess which line is blocking payment.
- A subscription is one recurring line. Re-adding it on the product page no
  longer stacks a quantity, and the cart repairs older stacked entries to one.
- The product-page Buy link carries the selected quantity to `/pay`; it used to
  hardcode `quantity=1` even when the buyer had chosen more.

### Catalogue and product detail

- Price sorting groups HBD and HIVE separately and says so. Raw prices are not
  compared across currencies, which previously claimed 3 HIVE was cheaper than
  5 HBD.
- The product description is rendered through the existing sanitised post
  renderer, so markdown, links and images read like the rest of the blog
  instead of literal markdown text.
- The “You bought this” badge is now derived from recent public account history
  for the signed-in buyer. It works across the apex and blog-host origins and
  cannot appear before a transfer was actually broadcast. The old local storage
  purchase recorder was removed.

### Loading state

- The product page retries when the blog load completes with no account or with
  an error. It could previously stay on its loading skeleton forever.

## Components

| Area | Files |
| --- | --- |
| Shared bounds | `src/config/blog.js` |
| Authoring | `src/services/productDraft.js`, `src/components/ProductFields.vue` |
| Chain parsing/listing | `src/services/hiveMarket.js`, `src/services/shopOrders.js` |
| Cart/checkout | `src/services/shopCart.js`, `src/stores/cart.js`, `src/pages/cart.vue`, `src/pages/checkout.vue` |
| Storefront | `src/pages/blog/BlogShop.vue`, `src/pages/blog/BlogProduct.vue` |
| Settings | `src/pages/blogSettings.vue` |
| Tests | `tests/unit/hive-market.spec.js`, `shop-cart.spec.js`, `shop-orders.spec.js`, `product-draft.spec.js`, `cart-page.spec.js`, `blog-shop.spec.js` |

## Authority and privacy

- No signing change. Every payment is still queued for wallet review.
- The purchase badge reads public account history for the signed-in account. It
  does not write purchase data to a server or another origin.
- No new storage key and no order database; local cart storage is unchanged.
- Blog hosts remain read-only.

## Verification

Local, 2026-12-01:

- `bunx vitest run` — **300 files / 2,843 tests** passing (full unit suite).
- Targeted shop suites pass: `hive-market`, `shop-cart`, `shop-orders`,
  `product-draft`, `cart-page`, `blog-shop`, `shop-membership`.
- `bunx quasar build` — succeeded (SPA build).
- `node scripts/e2e-run.mjs --config=playwright.functional.config.js
  e2e/blog.spec.js` — **34 checks passed**, including the new direct-checkout
  cart fallback and “remove unavailable item” flows.
- A full `bun run test:e2e` run passed 179 checks and hit four dashboard-spec
  timeouts/artifact `ENOENT` errors unrelated to the shop; the dashboard spec is
  owned by concurrent work in the same tree.
- `bun run lint` — ESLint is clean for the shop files. The repository gate is
  blocked by raw colours in the concurrent, unrelated account-recovery UI
  (`src/components/recovery/*`, `src/pages/recovery.vue`).

## Remaining

- Escrow, shipping calculation, fiat checkout, reviews and buyer protection
  remain explicit non-goals of the HOM MVP.
- The purchase badge walks the most recent 200 history rows. A long-tail
  purchase older than that window is still visible in `/orders`, which walks
  more history.
- The canonical HOM spec still has no versioned RFC; the shared bounds are
  Banksia's defensive reading of the reference backend.
