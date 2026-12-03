# W179 — Market trading revamp

Date: 2026-12-03
Status: implemented, verified locally

## Why

`/market` exposed every user to the same limit-order form: price, amount,
total and a fill-or-kill checkbox. That form assumed the user already knew what
a limit order was, which price to pick and what a partial fill would leave
behind. The page worked, but it made the common jobs slow:

- "I need this much HBD or HIVE now, and I will pay a little more for it."
- "Get me the best price inside today's likely range."
- "Let me work both sides of the book."

Hive has no market-order operation. Every trade is a limit order, so the ticket
has to translate intent into the two bounds the chain understands: how much of
the spend asset leaves the account, and the least it may receive back.

## Shipped

### Three intents

- **Get it now** — accepts either what the user spends or what they receive,
  walks up to 200 book levels, shows the expected average and worst price, and
  places a marketable limit with a hard cap and a 0.20% buffer. All-or-nothing
  is the default; "fill now, rest the rest" is the explicit alternative.
- **My price** — a price ladder over the recent trade range with markers for
  best bid, mid, best ask, external fair value and the chain median. Instant,
  fair and patient presets, an exact price input, a qualitative fill outlook
  and 1 hour / 1 day / 7 day / 27 day expiry.
- **Advanced** — single order with exact price and all-or-nothing, a stepped
  ladder, a click-to-stack basket, and a two-sided quote with spread and
  inventory skew. Ladders and two-sided quotes can queue cancels for matching
  open orders first, with the freed funds counted toward the new review.

### Pricing and guidance

- Depth walks for a HIVE target (`depthQuote`), a fixed HBD budget
  (`depthQuoteForSpend`) and a fixed HBD target on the sell side
  (`depthQuoteForReceive`).
- External fair value from HIVE/USD ÷ HBD/USD, plus the chain median, shown as
  ladder markers and as premium/discount against the expected fill.
- Exact on-chain amounts: `amount_to_sell` and `min_to_receive` are rounded in
  the protective direction and shown in an "Exact on-chain amounts" disclosure.
- Open quote averages versus mid, liquid inventory, funds committed to open
  bids and asks, and HIVE exposure if every order fills.

### Safety

- Fat-finger warning beyond 5% from mid, requiring an explicit acknowledgement.
- Duplicate-price warning, sub-0.001 minimum, savings-HBD hint with a wallet
  link, and a clear explanation of all-or-nothing versus a resting remainder.
- Active-key queue review is unchanged. Orders, ladders, baskets and cancels
  all queue before broadcast.
- A cancel-first replace warns about the gap between cancelling and re-placing.

### Layout

- The ticket is stickier and wider on desktop, and scrolls internally on short
  viewports so the submit stays reachable.
- Mobile gets a fixed Get HIVE / Get HBD bar that opens the ticket in spend
  mode, clears stale amounts and scrolls to it.
- The order book gains cumulative depth bars, recent-range context and own-order
  markers. The tape moves the taker under the time instead of clipping a fifth
  column.
- Price alerts are stored locally and checked on each 15 second refresh.

## Components and services

| File | Responsibility |
| --- | --- |
| `src/services/market.js` | Depth walks, order plans, ticker bounds, fill outlook, fair value, premiums, ladders, two-sided quotes, inventory, ticket validation and expiry |
| `src/components/market/MarketTradePanel.vue` | Intent doors, amount/direction controls, expiry, warnings, receipt handoff and submit |
| `src/components/market/MarketPriceLadder.vue` | Accessible range input with band and market markers |
| `src/components/market/MarketOrderReceipt.vue` | Expected versus worst case, premiums, timing and exact amounts |
| `src/components/market/MarketLadderBuilder.vue` | Stepped ladder and cancel-first replace |
| `src/components/market/MarketOrderBasket.vue` | Click-to-stack explicit levels and cancel-first replace |
| `src/components/market/MarketBothSides.vue` | Two-sided quote, skew, capture estimate and cancel-first replace |
| `src/components/market/MarketInventory.vue` | Liquid, committed, held and settled HIVE/HBD, plus open quote averages |
| `src/components/market/MarketPriceAlert.vue` | Local price alerts checked on refresh |
| `src/components/market/MarketExpiryPicker.vue` | Shared 1h–27d expiry control |
| `src/components/market/MarketOrderBook.vue` | Depth bars, recent range, own-order markers and builder clicks |
| `src/components/market/MarketOpenOrders.vue` | Side filters, distance from mid, cancel one or all |
| `src/components/internalMarket.vue` | Market data, fair value, layout, queueing, replace funds and mobile bar |

## Performance

- The advanced builders, order receipt and price ladder are async components.
  They load when the relevant ticket is opened, not with the route.
- Shared ticket primitives live in the market components instead of the global
  stylesheet, so the home CSS budget stays intact.
- The median price is parsed in `market.js` instead of importing the larger
  network service.
- `/market` total JS budget moved from 328 KB to 335 KB for the added pricing,
  inventory and advanced tools. Route JS remains inside the 188 KB budget.

## Verification

- `bun run lint`
- `bun run test` — 352 files, 3303 tests
- `bunx quasar build`
- Axe clean on `/market` at 1440px and 390px
- Browser smoke at 1440×1100, 1440×768 and 390×844, including a queued sell,
  a fat-finger acknowledgement and the mobile quick-trade bar.

## Deliberate limits

- "Get it now" is a marketable limit with a hard cap, not a chain-level market
  order. This is what makes the premium honest.
- Fill likelihood is a qualitative signal from the live book and the last 100
  trades, not a fabricated probability.
- Realized PnL is not shown because the app does not load per-account cost
  basis. The inventory reports exposure and open quote averages instead.
- Re-quote is an explicit cancel-first replace, not an atomic operation, and the
  UI warns about the gap.
- The full chart remains on `/markets` and is linked from the trading header.

## Queue authorities

| Action | Authority |
| --- | --- |
| Create limit order (`limit_order_create`) | active |
| Cancel limit order (`limit_order_cancel`) | active |
