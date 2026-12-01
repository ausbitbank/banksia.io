# Performance dashboard

Generated 2026-12-01T15:20:33.905Z from commit `2538be6` (local).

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
| Home | 156 ms | 740 ms | 0.010 | 141.100 KB | 218.800 KB | 54.500 KB | 482.700 KB | 200 |
| Browse | 52 ms | 2348 ms | 0 | 141.100 KB | 187.600 KB | 52 KB | 449 KB | 184 |
| Block 1 | 48 ms | 1268 ms | 0 | 141.100 KB | 169.900 KB | 47.300 KB | 426.700 KB | 138 |
| Post | 52 ms | 2704 ms | 0 | 141.100 KB | 372.500 KB | 54.500 KB | 638.100 KB | 191 |
| Wallet | 48 ms | 1956 ms | 0.029 | 141.100 KB | 213.800 KB | 52.900 KB | 485 KB | 191 |
| Internal market | 48 ms | 380 ms | 0.025 | 141.100 KB | 167.200 KB | 47.600 KB | 425.900 KB | 135 |
| Compose | 40 ms | 460 ms | 0.007 | 141.100 KB | 275.500 KB | 51.400 KB | 536.300 KB | 159 |
| Search | 48 ms | 392 ms | 0.016 | 141.100 KB | 163.200 KB | 47.900 KB | 420.600 KB | 138 |

## LCP element

The gap between FCP and LCP is almost always the first chain read or the first
post image, not the JS shell. This table names the element that actually won.

| Route | LCP | Element |
| --- | ---: | --- |
| Home | 740 ms | `SPAN data-notice__text` |
| Browse | 2348 ms | `IMG q-img__image q-img__image--with-transition q-img__image--loaded https://images.hive.blog/480x0/https://dgtzuqphqg23d` |
| Block 1 | 1268 ms | `SPAN block-metric__value block-metric__mono` |
| Post | 2704 ms | `IMG https://images.hive.blog/p/23KQwnti57stuXpnvnU2ByoTTe7rtyo8v5uYk1kPymfyjguJmftL7537KDU3LSmGFFxDipLuZBrmJzt1NMLvKJPXj` |
| Wallet | 1956 ms | `DIV col-12 text-center full-width account-header` |
| Internal market | 380 ms | `P market-intro` |
| Compose | 460 ms | `P compose-hint` |
| Search | 392 ms | `P page-intro` |

Initial bundle snapshot: **189.100 KB gzip**
/ **162.600 KB Brotli** (entry shell and
modulepreloads).

The home shell also carries the pre-warmed snapshot: **8.9 KB Brotli** (38.2 KB JSON). It is HTML transfer, not JS.

## Budgets

`docs/performance/budgets.json` is enforced by `bun run perf:check` in CI.

| Route | Initial JS KB | Route JS KB | CSS KB | Total KB | LCP ms | CLS |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Home | 160 | 224 | 55 | 580 | 2500 | 0.1 |
| Browse | 160 | 193 | 55 | 580 | 4200 | 0.1 |
| Block 1 | 160 | 175 | 55 | 540 | 2500 | 0.1 |
| Post | 160 | 378 | 55 | 720 | 3500 | 0.1 |
| Wallet | 160 | 219 | 55 | 580 | 3500 | 0.1 |
| Internal market | 160 | 172 | 55 | 520 | 2000 | 0.1 |
| Compose | 160 | 281 | 55 | 560 | 2000 | 0.1 |
| Search | 160 | 168 | 55 | 520 | 2000 | 0.1 |

## Largest chunks

| Asset | Raw | gzip | Brotli |
| --- | ---: | ---: | ---: |
| `browser-BhLO-hLA.js` | 361.700 KB | 139 KB | 116.900 KB |
| `index-pz71o8qq.css` | 253.100 KB | 43.500 KB | 34.800 KB |
| `index-Dy4EvZ9t.js` | 248.500 KB | 80 KB | 68.700 KB |
| `recovery-CRjf7Xov.js` | 182.800 KB | 50.400 KB | 41.800 KB |
| `compose-9q-xnKGo.js` | 180.200 KB | 47.100 KB | 40.100 KB |
| `Index-DTSXpxA5.js` | 159 KB | 42.800 KB | 36.200 KB |
| `blogVault-8IgejukJ.js` | 118.300 KB | 30.900 KB | 26.900 KB |
| `wallet-B0tnDwpK.js` | 114.100 KB | 30.400 KB | 26.200 KB |
| `MainLayout-DU6rqX7g.js` | 112.400 KB | 32.400 KB | 27.700 KB |
| `votes-BZmWhBC-.js` | 97.900 KB | 27 KB | 23.900 KB |
| `dist-Lbnn-ipf.js` | 94.400 KB | 33.400 KB | 29.200 KB |
| `account-CijACrFx.js` | 70.400 KB | 19.200 KB | 16.700 KB |

See [bundle analysis](bundle-analysis.md) for the dependency notes and the W22
changes.

## History

| Run | Commit | Generated | Routes |
| --- | --- | --- | --- |
| local | 2538be6 | 2026-12-01 15:20 | Home LCP 740ms / total 482.7KB<br>Browse LCP 2348ms / total 449KB<br>Block 1 LCP 1268ms / total 426.7KB<br>Post LCP 2704ms / total 638.1KB<br>Wallet LCP 1956ms / total 485KB<br>Internal market LCP 380ms / total 425.9KB<br>Compose LCP 460ms / total 536.3KB<br>Search LCP 392ms / total 420.6KB |
| local | 697e035 | 2026-12-01 00:53 | Home LCP 164ms / total 465.1KB<br>Browse LCP 2580ms / total 472.7KB<br>Block 1 LCP 64ms / total 404.2KB<br>Post LCP 2676ms / total 618.2KB<br>Wallet LCP 2108ms / total 465.1KB<br>Internal market LCP 328ms / total 399.3KB<br>Compose LCP 60ms / total 508.8KB<br>Search LCP 316ms / total 403.3KB |
| local | 80ab748 | 2026-11-30 02:26 | Home LCP 596ms / total 462.1KB<br>Browse LCP 2220ms / total 426.6KB<br>Block 1 LCP 1224ms / total 401.2KB<br>Post LCP 2756ms / total 613.1KB<br>Wallet LCP 2340ms / total 462.1KB<br>Internal market LCP 372ms / total 396.4KB<br>Compose LCP 396ms / total 491.8KB<br>Search LCP 316ms / total 400.3KB |
| local | eda8d8a | 2026-11-28 17:18 | Home LCP 1248ms / total 459.8KB<br>Browse LCP 2416ms / total 424.4KB<br>Block 1 LCP 1228ms / total 399.4KB<br>Post LCP 2576ms / total 603.7KB<br>Wallet LCP 1616ms / total 452.7KB<br>Internal market LCP 308ms / total 394.6KB<br>Compose LCP 380ms / total 465.9KB<br>Search LCP 308ms / total 398.3KB |
| local | 326ad27 | 2026-11-26 02:19 | Home LCP 1128ms / total 434.4KB<br>Browse LCP 2980ms / total 399.8KB<br>Block 1 LCP 1228ms / total 371.8KB<br>Post LCP 2916ms / total 563KB<br>Wallet LCP 1812ms / total 421.3KB<br>Internal market LCP 324ms / total 365.6KB<br>Compose LCP 380ms / total 414.3KB<br>Search LCP 316ms / total 376.1KB |
| snapshot-first | 3c0ec1c | 2026-11-22 08:08 | Home LCP 1188ms / total 384.4KB<br>Browse LCP 2300ms / total 386.3KB<br>Block 1 LCP 1480ms / total 339.8KB<br>Post LCP 2168ms / total 508KB<br>Wallet LCP 2084ms / total 388.1KB<br>Internal market LCP 312ms / total 333.7KB<br>Compose LCP 360ms / total 376.2KB<br>Search LCP 288ms / total 336.8KB |
| snapshot-first | 3c0ec1c | 2026-11-22 08:07 | Home LCP 1140ms / total 384.4KB<br>Browse LCP 2288ms / total 386.3KB<br>Block 1 LCP 1616ms / total 339.8KB<br>Post LCP 2712ms / total 508KB<br>Wallet LCP 2028ms / total 388.1KB<br>Internal market LCP 304ms / total 333.7KB<br>Compose LCP 344ms / total 376.2KB<br>Search LCP 288ms / total 336.8KB |
| slow-api-300ms | 3c0ec1c | 2026-11-22 07:52 | Home LCP 1720ms / total 385.1KB<br>Browse LCP 3700ms / total 400.9KB<br>Block 1 LCP 1540ms / total 340.5KB<br>Post LCP 2660ms / total 509.6KB<br>Wallet LCP 2300ms / total 389.6KB<br>Internal market LCP 332ms / total 334.5KB<br>Compose LCP 368ms / total 376.9KB<br>Search LCP 308ms / total 337.6KB |

## Commands

```sh
bun run build       # produce dist/spa
bun run perf        # write latest.json, history.jsonl and this dashboard
bun run perf:check  # run the same measurement and fail on budget regressions
```
