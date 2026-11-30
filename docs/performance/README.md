# Performance dashboard

Generated 2026-11-30T02:26:32.296Z from commit `80ab748` (local).

This dashboard measures the built SPA served by `scripts/serve-dist.mjs` with
Brotli/gzip compression and a cold browser cache. It records Core Web Vitals
and encoded transfer sizes for the main explorer routes plus the compose and
search pages. It is intentionally repeatable locally and in CI rather than tied
to a hosted Lighthouse account.

No simulated network latency. Set `PERF_API_LATENCY_MS` / `PERF_IMAGE_LATENCY_MS` to model
slow public nodes and media hosts, and `PERF_SETTLE_MS` to extend the
measurement window.

## Latest run

| Route | FCP | LCP | CLS | Initial JS | Route JS | CSS | Total transfer | Requests |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Home | 84 ms | 596 ms | 0.002 | 139.900 KB | 200.700 KB | 54.200 KB | 462.100 KB | 197 |
| Browse | 56 ms | 2220 ms | 0 | 139.900 KB | 168.200 KB | 51.300 KB | 426.600 KB | 181 |
| Block 1 | 48 ms | 1224 ms | 0 | 139.900 KB | 147.400 KB | 46.600 KB | 401.200 KB | 130 |
| Post | 52 ms | 2756 ms | 0 | 139.900 KB | 350.600 KB | 53.700 KB | 613.100 KB | 183 |
| Wallet | 44 ms | 2340 ms | 0.029 | 139.900 KB | 194.500 KB | 51.700 KB | 462.100 KB | 180 |
| Internal market | 52 ms | 372 ms | 0.025 | 139.900 KB | 140.600 KB | 46.900 KB | 396.400 KB | 125 |
| Compose | 48 ms | 396 ms | 0.008 | 139.900 KB | 234 KB | 50.600 KB | 491.800 KB | 142 |
| Search | 56 ms | 316 ms | 0.016 | 139.900 KB | 145.900 KB | 47.200 KB | 400.300 KB | 132 |

## LCP element

The gap between FCP and LCP is almost always the first chain read or the first
post image, not the JS shell. This table names the element that actually won.

| Route | LCP | Element |
| --- | ---: | --- |
| Home | 596 ms | `P home-head__tagline` |
| Browse | 2220 ms | `IMG q-img__image q-img__image--with-transition q-img__image--loaded https://images.hive.blog/480x0/https://i.ecency.com/` |
| Block 1 | 1224 ms | `SPAN block-metric__value block-metric__mono` |
| Post | 2756 ms | `IMG https://images.hive.blog/p/23KQwnti57stuXpnvnU2ByoTTe7rtyo8v5uYk1kPymfyjguJmftL7537KDU3LSmGFFxDipLuZBrmJzt1NMLvKJPXj` |
| Wallet | 2340 ms | `DIV col-12 text-center full-width account-header` |
| Internal market | 372 ms | `P market-intro` |
| Compose | 396 ms | `P compose-hint` |
| Search | 316 ms | `P page-intro` |

Initial bundle snapshot: **187.600 KB gzip**
/ **161.300 KB Brotli** (entry shell and
modulepreloads).

The home shell also carries the pre-warmed snapshot: **9.6 KB Brotli** (38.6 KB JSON). It is HTML transfer, not JS.

## Budgets

`docs/performance/budgets.json` is enforced by `bun run perf:check` in CI.

The 2026-11-30 refresh reconciles the budgets with the Vault relay, membership
and blog launch work shipped after `cc8d6f7` (relay marketplace, membership
renewal, encrypted Vault compose and the wallet dialog refresh). Measured route
JS is 200.7 KB Home, 168.2 KB Browse, 350.6 KB Post, 194.5 KB Wallet and 234 KB
Compose; total JS is 280.5–490.4 KB across the tracked routes. Post, Wallet and
Compose budgets were raised by 8–26 KB with roughly 4 KB headroom; the remaining
routes already had enough room. Initial JS (160 KB), CSS (55 KB), LCP and CLS
budgets are unchanged.

| Route | Initial JS KB | Route JS KB | CSS KB | Total KB | LCP ms | CLS |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Home | 160 | 202 | 55 | 580 | 2500 | 0.1 |
| Browse | 160 | 170 | 55 | 580 | 4200 | 0.1 |
| Block 1 | 160 | 148 | 55 | 540 | 2500 | 0.1 |
| Post | 160 | 355 | 55 | 720 | 3500 | 0.1 |
| Wallet | 160 | 199 | 55 | 580 | 3500 | 0.1 |
| Internal market | 160 | 141 | 55 | 520 | 2000 | 0.1 |
| Compose | 160 | 238 | 55 | 560 | 2000 | 0.1 |
| Search | 160 | 146 | 55 | 520 | 2000 | 0.1 |

## Largest chunks

| Asset | Raw | gzip | Brotli |
| --- | ---: | ---: | ---: |
| `browser-BhLO-hLA.js` | 361.700 KB | 139 KB | 116.900 KB |
| `index-DbFSeGIo.css` | 252.100 KB | 43.300 KB | 34.600 KB |
| `index-U_gVWNdv.js` | 243.300 KB | 78.900 KB | 67.800 KB |
| `compose-BpYK0S7A.js` | 176.900 KB | 46.200 KB | 39.300 KB |
| `Index-CIg_6e9q.js` | 160.400 KB | 43.400 KB | 36.600 KB |
| `wallet-De5_Vk94.js` | 105.900 KB | 28.600 KB | 24.700 KB |
| `MainLayout-CK2PKwFg.js` | 103.400 KB | 30.100 KB | 25.900 KB |
| `votes-CJ1K2ndP.js` | 97.900 KB | 27 KB | 23.900 KB |
| `dist-Lbnn-ipf.js` | 94.400 KB | 33.400 KB | 29.200 KB |
| `account-BvXax1b2.js` | 78.300 KB | 21.800 KB | 19 KB |
| `blogVault-CR0f5heJ.js` | 69.700 KB | 19.600 KB | 17.300 KB |
| `blogSettings-DK_vU1cZ.js` | 64.800 KB | 16.900 KB | 14.800 KB |

See [bundle analysis](bundle-analysis.md) for the dependency notes and the W22
changes.

## History

| Run | Commit | Generated | Routes |
| --- | --- | --- | --- |
| local | 80ab748 | 2026-11-30 02:26 | Home LCP 596ms / total 462.1KB<br>Browse LCP 2220ms / total 426.6KB<br>Block 1 LCP 1224ms / total 401.2KB<br>Post LCP 2756ms / total 613.1KB<br>Wallet LCP 2340ms / total 462.1KB<br>Internal market LCP 372ms / total 396.4KB<br>Compose LCP 396ms / total 491.8KB<br>Search LCP 316ms / total 400.3KB |
| local | eda8d8a | 2026-11-28 17:18 | Home LCP 1248ms / total 459.8KB<br>Browse LCP 2416ms / total 424.4KB<br>Block 1 LCP 1228ms / total 399.4KB<br>Post LCP 2576ms / total 603.7KB<br>Wallet LCP 1616ms / total 452.7KB<br>Internal market LCP 308ms / total 394.6KB<br>Compose LCP 380ms / total 465.9KB<br>Search LCP 308ms / total 398.3KB |
| local | 326ad27 | 2026-11-26 02:19 | Home LCP 1128ms / total 434.4KB<br>Browse LCP 2980ms / total 399.8KB<br>Block 1 LCP 1228ms / total 371.8KB<br>Post LCP 2916ms / total 563KB<br>Wallet LCP 1812ms / total 421.3KB<br>Internal market LCP 324ms / total 365.6KB<br>Compose LCP 380ms / total 414.3KB<br>Search LCP 316ms / total 376.1KB |
| snapshot-first | 3c0ec1c | 2026-11-22 08:08 | Home LCP 1188ms / total 384.4KB<br>Browse LCP 2300ms / total 386.3KB<br>Block 1 LCP 1480ms / total 339.8KB<br>Post LCP 2168ms / total 508KB<br>Wallet LCP 2084ms / total 388.1KB<br>Internal market LCP 312ms / total 333.7KB<br>Compose LCP 360ms / total 376.2KB<br>Search LCP 288ms / total 336.8KB |
| snapshot-first | 3c0ec1c | 2026-11-22 08:07 | Home LCP 1140ms / total 384.4KB<br>Browse LCP 2288ms / total 386.3KB<br>Block 1 LCP 1616ms / total 339.8KB<br>Post LCP 2712ms / total 508KB<br>Wallet LCP 2028ms / total 388.1KB<br>Internal market LCP 304ms / total 333.7KB<br>Compose LCP 344ms / total 376.2KB<br>Search LCP 288ms / total 336.8KB |
| slow-api-300ms | 3c0ec1c | 2026-11-22 07:52 | Home LCP 1720ms / total 385.1KB<br>Browse LCP 3700ms / total 400.9KB<br>Block 1 LCP 1540ms / total 340.5KB<br>Post LCP 2660ms / total 509.6KB<br>Wallet LCP 2300ms / total 389.6KB<br>Internal market LCP 332ms / total 334.5KB<br>Compose LCP 368ms / total 376.9KB<br>Search LCP 308ms / total 337.6KB |
| perf-pass-cache | e880ed6 | 2026-11-21 23:47 | Home LCP 2984ms / total 387.4KB<br>Browse LCP 2724ms / total 459.2KB<br>Block 1 LCP 1556ms / total 343.8KB<br>Post LCP 2356ms / total 507.6KB<br>Wallet LCP 2384ms / total 388.1KB<br>Internal market LCP 328ms / total 333.8KB<br>Compose LCP 360ms / total 376.2KB<br>Search LCP 288ms / total 336.8KB |
| perf-pass-linkify | fb152e9 | 2026-11-21 23:44 | Home LCP 3196ms / total 387.4KB<br>Browse LCP 2720ms / total 459.2KB<br>Block 1 LCP 1564ms / total 343.8KB<br>Post LCP 2284ms / total 507.6KB<br>Wallet LCP 2140ms / total 388.1KB<br>Internal market LCP 316ms / total 333.8KB<br>Compose LCP 408ms / total 376.2KB<br>Search LCP 284ms / total 336.8KB |

## Commands

```sh
bun run build       # produce dist/spa
bun run perf        # write latest.json, history.jsonl and this dashboard
bun run perf:check  # run the same measurement and fail on budget regressions
```
