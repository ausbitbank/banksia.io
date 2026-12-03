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
| `src/components/market/MarketGridBuilder.vue` | Grid planner, side selection, simulation, cancel-first replace |
| `src/components/market/MarketOrderBook.vue` | Row change flashes and existing depth cues |
| `src/components/market/MarketTrades.vue` | New-trade tape animation |
| `src/components/internalMarket.vue` | Chart layout, 500-level book, 1,000 trades, faster refresh and confirmation |
| `src/services/market.js` | Candles, EMA/RSI, pulse, grid plan and grid simulation |

## Verification

- `bun run lint`
- `bun run test` — 3312 tests
- `bun run build`
- `bun run perf:check` — `/market` inside its 200 KB route / 345 KB total JS budget
- Axe clean on `/market` at 1440px and 390px

## Limits

- The grid simulator is a one-pass price-crossing model, not a queue-position
  backtest, and it never shorts.
- The page cannot sign unattended. A grid queues through the active-key review;
  automatic re-quoting needs the existing queue/signer flow.
- The pulse is descriptive, not predictive.
