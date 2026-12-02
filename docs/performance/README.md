# Performance dashboard

Generated 2026-12-02T04:27:43.174Z from commit `48a9585` (local).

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
| Home | 140 ms | 676 ms | 0.007 | 141.500 KB | 226 KB | 55.500 KB | 491.500 KB | 202 |
| Browse | 44 ms | 2416 ms | 0 | 141.500 KB | 193.200 KB | 52.500 KB | 526.700 KB | 187 |
| Block 1 | 60 ms | 1232 ms | 0 | 141.500 KB | 175.500 KB | 47.900 KB | 433.400 KB | 139 |
| Post | 48 ms | 2616 ms | 0 | 141.500 KB | 378.200 KB | 55.100 KB | 644.900 KB | 192 |
| Wallet | 44 ms | 2148 ms | 0.029 | 141.500 KB | 219.800 KB | 53.500 KB | 492.100 KB | 192 |
| Internal market | 40 ms | 348 ms | 0.025 | 141.500 KB | 172.800 KB | 48.200 KB | 432.700 KB | 136 |
| Compose | 56 ms | 416 ms | 0.007 | 141.500 KB | 281.200 KB | 51.900 KB | 543.100 KB | 160 |
| Search | 48 ms | 328 ms | 0.015 | 141.500 KB | 168.900 KB | 48.400 KB | 427.400 KB | 139 |

## LCP element

The gap between FCP and LCP is almost always the first chain read or the first
post image, not the JS shell. This table names the element that actually won.

| Route | LCP | Element |
| --- | ---: | --- |
| Home | 676 ms | `SPAN data-notice__text` |
| Browse | 2416 ms | `IMG q-img__image q-img__image--with-transition q-img__image--loaded https://images.hive.blog/480x0/https://images.hive.b` |
| Block 1 | 1232 ms | `SPAN block-metric__value block-metric__mono` |
| Post | 2616 ms | `IMG https://images.hive.blog/p/23KQwnti57stuXpnvnU2ByoTTe7rtyo8v5uYk1kPymfyjguJmftL7537KDU3LSmGFFxDipLuZBrmJzt1NMLvKJPXj` |
| Wallet | 2148 ms | `DIV col-12 text-center full-width account-header` |
| Internal market | 348 ms | `P market-intro` |
| Compose | 416 ms | `P compose-hint` |
| Search | 328 ms | `P page-intro` |

Initial bundle snapshot: **189.400 KB gzip**
/ **163 KB Brotli** (entry shell and
modulepreloads).

The home shell also carries the pre-warmed snapshot: **8.2 KB Brotli** (37.5 KB JSON). It is HTML transfer, not JS.

## Budgets

`docs/performance/budgets.json` is enforced by `bun run perf:check` in CI.

| Route | Initial JS KB | Route JS KB | CSS KB | Total KB | LCP ms | CLS |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Home | 160 | 231 | 56 | 580 | 2500 | 0.1 |
| Browse | 160 | 198 | 56 | 580 | 4200 | 0.1 |
| Block 1 | 160 | 180 | 56 | 540 | 2500 | 0.1 |
| Post | 160 | 383 | 56 | 720 | 3500 | 0.1 |
| Wallet | 160 | 225 | 56 | 580 | 3500 | 0.1 |
| Internal market | 160 | 178 | 56 | 520 | 2000 | 0.1 |
| Compose | 160 | 286 | 56 | 560 | 2000 | 0.1 |
| Search | 160 | 174 | 56 | 520 | 2000 | 0.1 |

## Largest chunks

| Asset | Raw | gzip | Brotli |
| --- | ---: | ---: | ---: |
| `browser-BhLO-hLA.js` | 361.700 KB | 139 KB | 116.900 KB |
| `index-BQpb0gct.css` | 253.100 KB | 43.500 KB | 34.800 KB |
| `index-BR63egd9.js` | 249.800 KB | 80.400 KB | 69 KB |
| `recovery-KTFekyT0.js` | 185.300 KB | 51 KB | 42.300 KB |
| `compose-BNlfAuFc.js` | 180.200 KB | 47.100 KB | 40 KB |
| `Index-D_ZKdt8C.js` | 159 KB | 42.800 KB | 36.200 KB |
| `MainLayout-BZd2dpI7.js` | 132.200 KB | 37.300 KB | 31.600 KB |
| `blogVault-y7qlEcwn.js` | 120 KB | 31.300 KB | 27.100 KB |
| `wallet-yovSyZr2.js` | 115.200 KB | 30.700 KB | 26.400 KB |
| `votes-DSdQsZSI.js` | 97.900 KB | 27 KB | 23.900 KB |
| `dist-Lbnn-ipf.js` | 94.400 KB | 33.400 KB | 29.200 KB |
| `account-OdYSRkL5.js` | 70.800 KB | 19.300 KB | 16.800 KB |

See [bundle analysis](bundle-analysis.md) for the dependency notes and the W22
changes.

## History

| Run | Commit | Generated | Routes |
| --- | --- | --- | --- |
| local | 48a9585 | 2026-12-02 04:27 | Home LCP 676ms / total 491.5KB<br>Browse LCP 2416ms / total 526.7KB<br>Block 1 LCP 1232ms / total 433.4KB<br>Post LCP 2616ms / total 644.9KB<br>Wallet LCP 2148ms / total 492.1KB<br>Internal market LCP 348ms / total 432.7KB<br>Compose LCP 416ms / total 543.1KB<br>Search LCP 328ms / total 427.4KB |
| local | 2538be6 | 2026-12-01 15:20 | Home LCP 740ms / total 482.7KB<br>Browse LCP 2348ms / total 449KB<br>Block 1 LCP 1268ms / total 426.7KB<br>Post LCP 2704ms / total 638.1KB<br>Wallet LCP 1956ms / total 485KB<br>Internal market LCP 380ms / total 425.9KB<br>Compose LCP 460ms / total 536.3KB<br>Search LCP 392ms / total 420.6KB |
| local | 697e035 | 2026-12-01 00:53 | Home LCP 164ms / total 465.1KB<br>Browse LCP 2580ms / total 472.7KB<br>Block 1 LCP 64ms / total 404.2KB<br>Post LCP 2676ms / total 618.2KB<br>Wallet LCP 2108ms / total 465.1KB<br>Internal market LCP 328ms / total 399.3KB<br>Compose LCP 60ms / total 508.8KB<br>Search LCP 316ms / total 403.3KB |
| local | 80ab748 | 2026-11-30 02:26 | Home LCP 596ms / total 462.1KB<br>Browse LCP 2220ms / total 426.6KB<br>Block 1 LCP 1224ms / total 401.2KB<br>Post LCP 2756ms / total 613.1KB<br>Wallet LCP 2340ms / total 462.1KB<br>Internal market LCP 372ms / total 396.4KB<br>Compose LCP 396ms / total 491.8KB<br>Search LCP 316ms / total 400.3KB |
| local | eda8d8a | 2026-11-28 17:18 | Home LCP 1248ms / total 459.8KB<br>Browse LCP 2416ms / total 424.4KB<br>Block 1 LCP 1228ms / total 399.4KB<br>Post LCP 2576ms / total 603.7KB<br>Wallet LCP 1616ms / total 452.7KB<br>Internal market LCP 308ms / total 394.6KB<br>Compose LCP 380ms / total 465.9KB<br>Search LCP 308ms / total 398.3KB |
| local | 326ad27 | 2026-11-26 02:19 | Home LCP 1128ms / total 434.4KB<br>Browse LCP 2980ms / total 399.8KB<br>Block 1 LCP 1228ms / total 371.8KB<br>Post LCP 2916ms / total 563KB<br>Wallet LCP 1812ms / total 421.3KB<br>Internal market LCP 324ms / total 365.6KB<br>Compose LCP 380ms / total 414.3KB<br>Search LCP 316ms / total 376.1KB |
| snapshot-first | 3c0ec1c | 2026-11-22 08:08 | Home LCP 1188ms / total 384.4KB<br>Browse LCP 2300ms / total 386.3KB<br>Block 1 LCP 1480ms / total 339.8KB<br>Post LCP 2168ms / total 508KB<br>Wallet LCP 2084ms / total 388.1KB<br>Internal market LCP 312ms / total 333.7KB<br>Compose LCP 360ms / total 376.2KB<br>Search LCP 288ms / total 336.8KB |
| snapshot-first | 3c0ec1c | 2026-11-22 08:07 | Home LCP 1140ms / total 384.4KB<br>Browse LCP 2288ms / total 386.3KB<br>Block 1 LCP 1616ms / total 339.8KB<br>Post LCP 2712ms / total 508KB<br>Wallet LCP 2028ms / total 388.1KB<br>Internal market LCP 304ms / total 333.7KB<br>Compose LCP 344ms / total 376.2KB<br>Search LCP 288ms / total 336.8KB |

## Commands

```sh
bun run build       # produce dist/spa
bun run perf        # write latest.json, history.jsonl and this dashboard
bun run perf:check  # run the same measurement and fail on budget regressions
```
