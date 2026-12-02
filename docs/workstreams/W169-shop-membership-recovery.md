# W169 — Shop and membership recovery UX

Date: 2026-12-02
Status: implemented, verified and deployed

## Scope

A first-run and recovery pass over the existing Hive Open Market shop and Banksia
Vault membership surfaces. The trust model is unchanged: the blog stays
read-only, every payment is still an exact direct transfer queued for wallet
review, and there is no server-side order storage. No payment, recurring-transfer,
signing or authority code was changed.

The pass covers:

1. Recovering a cart when every product is stale or unavailable.
2. Recovering from an empty or completely failed checkout.
3. Making the order list verifiable and honest about its history window.
4. Surfacing the subscription history scan limit and reader-key recovery path.
5. Plain-language fee and active-key copy on every payment surface.
6. Seller context and purchase-help links in shop cards and product detail.

## Findings

- The cart could remove stale lines only one at a time. If every product failed
  to load, the buyer had to delete each line before the cart became usable
  again. The empty state offered only "Browse blogs", with no route to an
  existing order.
- Checkout ended at a single "Try again" when every line failed, and at a single
  "Back to cart" when it had nothing to pay. Neither state linked to the buyer's
  orders or back to the catalogue. The seller name was plain text, so a buyer
  could not inspect the seller's public account before approving money.
- `/orders` listed purchases but offered no link to the on-chain transaction, so
  a buyer could not independently verify a payment from the page. The page also
  did not say that history reads stop after 3,000 rows.
- A subscription read failure showed a banner with no targeted retry. The
  subscriptions page computed `historyTruncated` but never rendered it, so a
  long-tail membership could silently look absent. The empty reader-key state did
  not explain that a key is created by subscribing on the device.
- Fee and authority copy was inconsistent: some surfaces said "no escrow" but
  not "no platform fee / no custody", and some said "before signing" rather than
  making clear that the wallet approves an active-key operation.
- Shop cards in a tag-sourced catalogue could mix authors without naming the
  seller. The product seller card's wording ("not a buyer-protection rating")
  still left room to read the signals as a score.
- Purchase recovery was only implicit: a buyer had to know that `/orders`
  exists and that Hive history, not a Banksia server, holds the receipt.

## Changes

### Cart (`src/pages/cart.vue`)

- Added **Remove unavailable items** to both stale-product banners. One action
  removes every line that could not be loaded and reloads the remaining cart.
- The empty state now links to **Your orders** as well as **Browse blogs**, and
  says that an existing payment can be checked there.
- The payment warning now states that Banksia takes no platform fee, holds no
  funds and queues each direct transfer for active-key approval.

### Checkout (`src/pages/checkout.vue`)

- The all-products-failed state now offers **Try again**, **Back to cart** and
  **Your orders**.
- The empty state now offers **Back to cart**, **Browse blogs** and
  **Your orders**.
- The seller in each line is a link to the public account page, so a buyer can
  inspect seller history before approving the operation.
- The warning states the fee/custody model and that the wallet approves the
  active-key operation.

### Orders (`src/pages/orders.vue`, `src/services/shopOrders.js`)

- `orderFromHistoryRow()` now exposes the non-virtual `txid` as an additive
  field. Nothing in the existing memo, amount, seller or cancellation logic
  changed.
- Each purchase and sale row links to `/tx/<txid>` so the payment can be
  verified on chain. Virtual/all-zero transaction ids are omitted.
- The header explains the 3,000-row read window, and the subscription-read
  failure banner has a targeted **Retry subscriptions** action.

### Subscriptions (`src/pages/subscriptions.vue`)

- Rendering `historyTruncated` for the first time: when the bounded history scan
  stops early, the page says older memberships and payments may be missing and
  links to the account's full transfer history.
- The header states that Banksia takes no platform cut, cannot reverse a
  payment, and that cancelling queues an active-key recurring transfer.
- The no-membership state links to order history and points to the encrypted
  reader-key recovery file for a membership paid on another device.
- The empty reader-key state explains how a key is created and how to recover
  one.

### Shop and product (`src/pages/blog/BlogShop.vue`, `src/pages/blog/BlogProduct.vue`)

- Shop cards name the seller and link to their public Banksia account with
  `target="_blank" rel="noopener noreferrer"`. This matters for tag-sourced shops
  where products can come from several authors.
- The shop header states the no-platform-cut, no-escrow model; the empty
  visitor state links to orders for an existing purchase.
- The seller card now says explicitly that the signals are public account data
  and that there are no ratings, reviews or buyer-protection score.
- Membership copy adds the no-fee/no-custody statement and the active-key
  cancellation path.
- The product warning adds a purchase-help link to `/orders`.

### Pay (`src/pages/pay.vue`)

- The legacy single-product surface gains the same fee/custody copy and a
  **Your orders** action. Its existing membership redirect guard is unchanged.

## Files

| Area | Files |
| --- | --- |
| Cart and checkout | `src/pages/cart.vue`, `src/pages/checkout.vue` |
| Orders | `src/pages/orders.vue`, `src/services/shopOrders.js` |
| Memberships | `src/pages/subscriptions.vue` |
| Shop and product | `src/pages/blog/BlogShop.vue`, `src/pages/blog/BlogProduct.vue` |
| Pay | `src/pages/pay.vue` |
| Unit tests | `tests/unit/cart-page.spec.js`, `tests/unit/shop-orders.spec.js` |
| E2E tests | `e2e/blog.spec.js`, `e2e/vault.spec.js` |

## Authority and privacy

- No signing, broadcasting, queue-safety, payment, recurring-transfer or
  authority semantics changed.
- No server-side order storage was added. Orders and subscriptions still read
  public chain history; the cart remains local only.
- The new `txid` is already public chain data. It adds a read-only link and does
  not persist anything new.
- Shop seller links open the public apex account page in a new tab with
  `noopener noreferrer`.
- No new tracking, analytics, storage key or network origin was introduced.
- Blog hosts remain read-only; every new apex link is absolute where the page can
  run on a blog host.

## Verification

Local, 2026-12-02:

- `bun run lint` — clean (ESLint, theme tokens, ARIA labels).
- `bun run test` — **324 files / 3,042 tests** passing.
- `bun run build` — succeeded. Build id
  `20261202T102851Z-34de73426d47`.
- `bun run test:e2e -- e2e/blog.spec.js` — **36 checks passed**, including the
  new cart bulk-removal recovery, checkout empty-state actions and the orders
  transaction link. The spec's blog-host tests hard-code port 4173, so the suite
  was run on the default port; `E2E_PORT=4213` refuses those host navigations.
- `bun run test:e2e:full -- e2e/vault.spec.js --grep="reader subscriptions|a
  plan with access but no open transfer"` — **3 checks passed**, covering
  subscriptions with an active plan, access without an open transfer, and the
  new empty state.
- Axe WCAG A/AA at 1440×900 and 390×844 passed for the changed shop catalogue,
  product detail, membership product, cart (including empty), checkout
  (including empty), orders, pay and subscriptions (including empty) states.

## Deployment

- Coordinator gate on the combined tree: `bun run lint` clean, **3,065 unit
  tests across 326 files**, build succeeded, `bun run test:e2e:full` **299
  passed with one unrelated `/health` axe flake that passed on rerun** (300
  checks total), `bun run perf:check` passed (one advisory browse LCP note).
- Live build: **`20261202T111148Z-7cf956010b57`**.
- Backup: `hurgenburgen:~/banksia-backups/banksia.io-20261202T111127Z.tar.gz`.
- Rollback:
  `./scripts/rollback.sh ~/banksia-backups/banksia.io-20261202T111127Z.tar.gz`.
- Live smoke: `/cart`, `/checkout`, `/orders`, `/subscriptions` and `/pay`
  return 200 at 1440 and 390 with one `h1`, no overflow, axe clean and no
  console errors; the empty states show the new recovery copy.

## Remaining

- Escrow, shipping calculation, fiat checkout, reviews and buyer protection
  remain explicit non-goals of the HOM MVP.
- The order list still walks at most 3,000 history rows, and subscriptions walk
  ten 1,000-row pages. Both now say so, but older long-tail history still needs a
  keyset/HAFSQL read or an opt-in index.
- Receipts are a link to the on-chain transaction, not an exported local
  receipt. JSON/CSV receipt export remains future work.
- Checkout-level completed-sale counts and purchase-bound reviews remain future
  seller-trust work.
- No live chain smoke was run for the new links; they use the existing public
  transaction and account routes.
