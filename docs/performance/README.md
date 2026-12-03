# Performance dashboard

Generated 2026-12-03T14:42:50.169Z from commit `341addd0` (local).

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
| Home | 76 ms | 176 ms | 0 | 145.300 KB | 245.800 KB | 57.300 KB | 518.100 KB | 186 |
| Browse | 56 ms | 2640 ms | 0 | 145.300 KB | 201.900 KB | 53.400 KB | 470.400 KB | 197 |
| Block 1 | 56 ms | 144 ms | 0 | 145.300 KB | 189.600 KB | 49.600 KB | 454.200 KB | 149 |
| Post | 52 ms | 2416 ms | 0.038 | 145.300 KB | 406.800 KB | 57.900 KB | 685.300 KB | 206 |
| Wallet | 100 ms | 1904 ms | 0.029 | 145.300 KB | 233.200 KB | 55.200 KB | 512.200 KB | 201 |
| Internal market | 52 ms | 316 ms | 0.041 | 145.300 KB | 200.300 KB | 53.100 KB | 470.100 KB | 146 |
| Compose | 56 ms | 148 ms | 0.007 | 145.300 KB | 301 KB | 53.600 KB | 569.700 KB | 176 |
| Search | 56 ms | 144 ms | 0.015 | 145.300 KB | 183.200 KB | 50.100 KB | 448.400 KB | 149 |

## LCP element

The gap between FCP and LCP is almost always the first chain read or the first
post image, not the JS shell. This table names the element that actually won.

| Route | LCP | Element |
| --- | ---: | --- |
| Home | 176 ms | `P` |
| Browse | 2640 ms | `IMG q-img__image q-img__image--with-transition q-img__image--loaded https://images.hive.blog/480x0/https://images.hive.b` |
| Block 1 | 144 ms | `P` |
| Post | 2416 ms | `IMG https://images.hive.blog/p/23KQwnti57stuXpnvnU2ByoTTe7rtyo8v5uYk1kPymfyjguJmftL7537KDU3LSmGFFxDipLuZBrmJzt1NMLvKJPXj` |
| Wallet | 1904 ms | `DIV col-12 text-center full-width account-header` |
| Internal market | 316 ms | `P market-intro` |
| Compose | 148 ms | `P` |
| Search | 144 ms | `P` |

Initial bundle snapshot: **194.300 KB gzip**
/ **166.800 KB Brotli** (entry shell and
modulepreloads).

The home shell also carries the pre-warmed snapshot: **10.1 KB Brotli** (39 KB JSON). It is HTML transfer, not JS.

## Budgets

`docs/performance/budgets.json` is enforced by `bun run perf:check` in CI.

| Route | Initial JS KB | Route JS KB | CSS KB | Total KB | LCP ms | CLS |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Home | 165 | 247 | 58 | 585 | 2500 | 0.1 |
| Browse | 165 | 209 | 58 | 580 | 4200 | 0.1 |
| Block 1 | 165 | 190 | 58 | 540 | 2500 | 0.1 |
| Post | 165 | 408 | 58 | 720 | 3500 | 0.1 |
| Wallet | 165 | 234 | 58 | 580 | 3500 | 0.1 |
| Internal market | 165 | 202 | 58 | 520 | 2000 | 0.1 |
| Compose | 165 | 303 | 58 | 572 | 2000 | 0.1 |
| Search | 165 | 184 | 58 | 520 | 2000 | 0.1 |

## Largest chunks

| Asset | Raw | gzip | Brotli |
| --- | ---: | ---: | ---: |
| `kokoro.worker-BjgE9-KN.js` | 1822.900 KB | 831 KB | 747.300 KB |
| `supertonic.worker-BbSIdXoK.js` | 536.200 KB | 153.300 KB | 125.900 KB |
| `browser-BhLO-hLA.js` | 361.700 KB | 139 KB | 116.900 KB |
| `index-BICu5uPy.js` | 290.200 KB | 92.400 KB | 79.200 KB |
| `index-C8Ul_N25.css` | 255.200 KB | 43.900 KB | 35.100 KB |
| `recovery-ab1227K7.js` | 185.300 KB | 51 KB | 42.300 KB |
| `compose-hL70jIw5.js` | 181.100 KB | 47.600 KB | 40.400 KB |
| `Index-BNm1Xv7j.js` | 174.600 KB | 47.100 KB | 39.500 KB |
| `MainLayout-Cr_JhK3B.js` | 123.900 KB | 34.800 KB | 29.800 KB |
| `blogVault-J3RO6egF.js` | 119.900 KB | 31.200 KB | 27.100 KB |
| `wallet-DJT6uLl6.js` | 114.900 KB | 30.600 KB | 26.300 KB |
| `votes-B0zstz2R.js` | 97.900 KB | 27 KB | 24 KB |

See [bundle analysis](bundle-analysis.md) for the dependency notes and the W22
changes.

## History

| Run | Commit | Generated | Routes |
| --- | --- | --- | --- |
| local | 341addd0 | 2026-12-03 14:42 | Home LCP 176ms / total 518.1KB<br>Browse LCP 2640ms / total 470.4KB<br>Block 1 LCP 144ms / total 454.2KB<br>Post LCP 2416ms / total 685.3KB<br>Wallet LCP 1904ms / total 512.2KB<br>Internal market LCP 316ms / total 470.1KB<br>Compose LCP 148ms / total 569.7KB<br>Search LCP 144ms / total 448.4KB |
| local | 7fa8d51 | 2026-12-02 10:48 | Home LCP 656ms / total 490.6KB<br>Browse LCP 2432ms / total 456.3KB<br>Block 1 LCP 1296ms / total 434KB<br>Post LCP 2484ms / total 652.6KB<br>Wallet LCP 2024ms / total 492.6KB<br>Internal market LCP 364ms / total 433.2KB<br>Compose LCP 448ms / total 543.7KB<br>Search LCP 344ms / total 428KB |
| local | 39af032 | 2026-12-02 04:54 | Home LCP 152ms / total 491.6KB<br>Browse LCP 2356ms / total 455.8KB<br>Block 1 LCP 48ms / total 433.5KB<br>Post LCP 2592ms / total 645KB<br>Wallet LCP 2136ms / total 492.1KB<br>Internal market LCP 340ms / total 432.7KB<br>Compose LCP 56ms / total 543.2KB<br>Search LCP 336ms / total 427.4KB |
| local | 48a9585 | 2026-12-02 04:27 | Home LCP 676ms / total 491.5KB<br>Browse LCP 2416ms / total 526.7KB<br>Block 1 LCP 1232ms / total 433.4KB<br>Post LCP 2616ms / total 644.9KB<br>Wallet LCP 2148ms / total 492.1KB<br>Internal market LCP 348ms / total 432.7KB<br>Compose LCP 416ms / total 543.1KB<br>Search LCP 328ms / total 427.4KB |
| local | 2538be6 | 2026-12-01 15:20 | Home LCP 740ms / total 482.7KB<br>Browse LCP 2348ms / total 449KB<br>Block 1 LCP 1268ms / total 426.7KB<br>Post LCP 2704ms / total 638.1KB<br>Wallet LCP 1956ms / total 485KB<br>Internal market LCP 380ms / total 425.9KB<br>Compose LCP 460ms / total 536.3KB<br>Search LCP 392ms / total 420.6KB |
| local | 697e035 | 2026-12-01 00:53 | Home LCP 164ms / total 465.1KB<br>Browse LCP 2580ms / total 472.7KB<br>Block 1 LCP 64ms / total 404.2KB<br>Post LCP 2676ms / total 618.2KB<br>Wallet LCP 2108ms / total 465.1KB<br>Internal market LCP 328ms / total 399.3KB<br>Compose LCP 60ms / total 508.8KB<br>Search LCP 316ms / total 403.3KB |
| local | 80ab748 | 2026-11-30 02:26 | Home LCP 596ms / total 462.1KB<br>Browse LCP 2220ms / total 426.6KB<br>Block 1 LCP 1224ms / total 401.2KB<br>Post LCP 2756ms / total 613.1KB<br>Wallet LCP 2340ms / total 462.1KB<br>Internal market LCP 372ms / total 396.4KB<br>Compose LCP 396ms / total 491.8KB<br>Search LCP 316ms / total 400.3KB |
| local | eda8d8a | 2026-11-28 17:18 | Home LCP 1248ms / total 459.8KB<br>Browse LCP 2416ms / total 424.4KB<br>Block 1 LCP 1228ms / total 399.4KB<br>Post LCP 2576ms / total 603.7KB<br>Wallet LCP 1616ms / total 452.7KB<br>Internal market LCP 308ms / total 394.6KB<br>Compose LCP 380ms / total 465.9KB<br>Search LCP 308ms / total 398.3KB |

## Commands

```sh
bun run build       # produce dist/spa
bun run perf        # write latest.json, history.jsonl and this dashboard
bun run perf:check  # run the same measurement and fail on budget regressions
```
