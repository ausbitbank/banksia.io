# W180 — Market charts, live activity and grid strategy

Date: 2026-12-03
Status: implemented, verified locally

## Why

The first market revamp made order entry intent-based, but the desk still had
no price history, no depth map beyond the visible book, and no way to watch a
fill land without refreshing. This pass turns the page into a professional
trading surface: charts, zoomable liquidity, visible live changes, faster
confirmation, and a grid strategy workbench.

## Shipped

### Charts

- **Price chart** from up to 1,000 recent trades. Candles or line, 1H/6H/24H/All,
  volume bars, EMA 20, crosshair readout, wheel zoom, drag pan and reset.
- **Depth chart** from up to 500 book levels. ±2%, ±5%, ±10% and full-book
  windows, log price and log depth, crosshair readout, and click-to-price.
- **Market pulse** card: 24h VWAP, buy/sell flow, book imbalance, spread, RSI,
  volatility and a coarse bid/ask-side bias. Explicitly heuristic, not advice.

### Live activity and confirmation

- Order book rows flash when their size changes.
- New tape rows fade in; the last price has a subtle pulse.
- Account balances and open orders refresh every 5 seconds, with a 1.5 second
  confirmation window for 30 seconds after queueing an order.
- Market data refreshes every 10 seconds instead of 15.

### Depth and wall alerts

- Extend the existing price-alert menu with **depth imbalance** alerts (bids or
  asks dominate inside ±2% of the mid) and **wall** alerts (a single level of at
  least N HIVE appears or disappears inside ±2%).
- Wall alerts seed the current book when added, so they fire on a change rather
  than immediately.
- All alert types stay local, are checked on each market refresh, and notify
  once before being removed.

### Paper trading

- Start a forward paper session from the current grid plan with configurable
  paper HBD and HIVE.
- Each rung fills once as new trades print. It never shorts and never signs.
- Shows equity, PnL, cash, inventory, buy/sell fill counts and the last fill.
- The session persists per account in local storage and resets on demand.

### Armed re-quote loop

- Arm the grid to watch its open orders. When a tracked rung disappears, the
  loop queues a replacement for active-key review.
- It checks that the price is still on the correct side of the mid and that the
  balance can fund the rung; it skips and logs otherwise.
- It rate-limits to five re-quotes a minute, pauses if most rungs vanish at
  once, and states clearly that it never signs by itself.
- The loop runs while the page is open; re-quotes enter the normal signing queue.

### Grid strategy

- Symmetric or one-sided grid builder with arithmetic/geometric spacing,
  inventory skew, per-level size, HBD/HIVE requirements, and profit per cycle.
- Side auto-selection based on the liquid balance: a wallet with only HBD gets
  a buy grid, only HIVE gets a sell grid, both gets a two-sided grid.
- Recent-sample simulation: fills, cycles, net HBD, remaining inventory and max
  inventory. It models price crossings, not queue position.
- Optional cancel-first replace for orders inside the grid range.
- Queues as a normal batch through the active-key review flow.

## Components

| File | Responsibility |
| --- | --- |
| `src/components/market/MarketPriceChart.vue` | Candles/line, volume, EMA, crosshair, zoom and pan |
| `src/components/market/MarketDepthChart.vue` | Zoomable full-book depth, log scales, click-to-price |
| `src/components/market/MarketPulse.vue` | Flow, imbalance, VWAP, RSI, volatility and bias |
| `src/components/market/MarketGridBuilder.vue` | Grid planner, side selection, simulation, paper session, armed re-quote loop, cancel-first replace |
| `src/components/market/MarketOrderBook.vue` | Row change flashes and existing depth cues |
| `src/components/market/MarketTrades.vue` | New-trade tape animation |
| `src/components/internalMarket.vue` | Chart layout, 500-level book, 1,000 trades, faster refresh and confirmation |
| `src/services/market.js` | Candles, EMA/RSI, pulse, grid plan and grid simulation |

## Verification

- `bun run lint`
- `bun run test` — market suite plus depth-alert and paper-grid coverage
- `bun run build`
- `bun run perf:check` — `/market` inside its 200 KB route / 345 KB total JS budget
- Axe clean on `/market` at 1440px and 390px

## Limits

- The grid simulator and paper session are one-pass price-crossing models, not
  queue-position backtests, and they never short.
- The page cannot sign unattended. The re-quote loop queues real orders through
  the active-key review; it does not hold or use keys itself.
- The loop runs while the page is open and pauses on mass cancellations or more
  than five re-quotes a minute.
- The pulse is descriptive, not predictive.
