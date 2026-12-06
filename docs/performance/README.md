# Performance dashboard

Generated 2026-12-06T13:21:50.673Z from commit `74693888` (local).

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
| Home | 96 ms | 508 ms | 0 | 146.300 KB | 250.800 KB | 56.700 KB | 524 KB | 194 |
| Browse | 60 ms | 2868 ms | 0 | 146.300 KB | 209.200 KB | 53.400 KB | 479.100 KB | 202 |
| Block 1 | 56 ms | 1196 ms | 0 | 146.300 KB | 197 KB | 49.500 KB | 463 KB | 156 |
| Post | 52 ms | 2428 ms | 0.038 | 146.300 KB | 415.200 KB | 58.100 KB | 695.400 KB | 211 |
| Wallet | 108 ms | 1820 ms | 0.029 | 146.300 KB | 247.700 KB | 55.500 KB | 528.600 KB | 234 |
| Internal market | 56 ms | 352 ms | 0.041 | 146.300 KB | 209.400 KB | 53 KB | 480.600 KB | 153 |
| Compose | 56 ms | 392 ms | 0.007 | 146.300 KB | 308.400 KB | 57.100 KB | 582.100 KB | 188 |
| Search | 56 ms | 316 ms | 0.016 | 146.300 KB | 190.800 KB | 50.100 KB | 457.400 KB | 156 |

## LCP element

The gap between FCP and LCP is almost always the first chain read or the first
post image, not the JS shell. This table names the element that actually won.

| Route | LCP | Element |
| --- | ---: | --- |
| Home | 508 ms | `P wrapped-banner__text` |
| Browse | 2868 ms | `IMG q-img__image q-img__image--with-transition q-img__image--loaded https://images.hive.blog/480x0/https://i.ecency.com/` |
| Block 1 | 1196 ms | `SPAN block-metric__value block-metric__mono` |
| Post | 2428 ms | `IMG https://images.hive.blog/p/23KQwnti57stuXpnvnU2ByoTTe7rtyo8v5uYk1kPymfyjguJmftL7537KDU3LSmGFFxDipLuZBrmJzt1NMLvKJPXj` |
| Wallet | 1820 ms | `DIV col-12 text-center full-width account-header account-header--has-cover` |
| Internal market | 352 ms | `P market-intro` |
| Compose | 392 ms | `DIV compose-checklist__detail` |
| Search | 316 ms | `P page-intro` |

Initial bundle snapshot: **195.900 KB gzip**
/ **167.900 KB Brotli** (entry shell and
modulepreloads).

The home shell also carries the pre-warmed snapshot: **9 KB Brotli** (38.6 KB JSON). It is HTML transfer, not JS.

## Budgets

`docs/performance/budgets.json` is enforced by `bun run perf:check` in CI.

| Route | Initial JS KB | Route JS KB | CSS KB | Total KB | LCP ms | CLS |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Home | 165 | 250 | 60 | 585 | 2500 | 0.1 |
| Browse | 165 | 209 | 60 | 580 | 4200 | 0.1 |
| Block 1 | 165 | 196 | 60 | 540 | 2500 | 0.1 |
| Post | 165 | 414 | 60 | 720 | 3500 | 0.1 |
| Wallet | 165 | 240 | 60 | 580 | 3500 | 0.1 |
| Internal market | 165 | 209 | 60 | 520 | 2000 | 0.1 |
| Compose | 165 | 332 | 60 | 605 | 2000 | 0.1 |
| Search | 165 | 190 | 60 | 520 | 2000 | 0.1 |

## Largest chunks

| Asset | Raw | gzip | Brotli |
| --- | ---: | ---: | ---: |
| `asr.worker-UbNCP7Mf.js` | 535.600 KB | 153 KB | 125.700 KB |
| `VisualEditor-BeAdiuvg.js` | 511.300 KB | 158.600 KB | 134.300 KB |
| `vad-DafIcSxN.js` | 424.900 KB | 114 KB | 83.900 KB |
| `browser-ulOyGavg.js` | 361.700 KB | 139 KB | 117 KB |
| `index-GWjRguAM.js` | 294.800 KB | 93.700 KB | 80.100 KB |
| `index-DiOCLrdW.css` | 255.400 KB | 44 KB | 35.200 KB |
| `compose-CGp7bHIJ.js` | 212.600 KB | 57 KB | 48.200 KB |
| `recovery-Ixu_NL9B.js` | 185.300 KB | 51 KB | 42.300 KB |
| `Index-CkZNqy_C.js` | 157.200 KB | 43.100 KB | 36.200 KB |
| `harper.worker-C-ikApsY.js` | 145.400 KB | 29.300 KB | 18.500 KB |
| `MainLayout-CsAZALzn.js` | 123.500 KB | 34.800 KB | 29.800 KB |
| `wallet-BFNadent.js` | 121.800 KB | 32.500 KB | 27.800 KB |

See [bundle analysis](bundle-analysis.md) for the dependency notes and the W22
changes.

## History

| Run | Commit | Generated | Routes |
| --- | --- | --- | --- |
| local | 74693888 | 2026-12-06 13:21 | Home LCP 508ms / total 524KB<br>Browse LCP 2868ms / total 479.1KB<br>Block 1 LCP 1196ms / total 463KB<br>Post LCP 2428ms / total 695.4KB<br>Wallet LCP 1820ms / total 528.6KB<br>Internal market LCP 352ms / total 480.6KB<br>Compose LCP 392ms / total 582.1KB<br>Search LCP 316ms / total 457.4KB |
| local | 58e9b193 | 2026-12-06 02:24 | Home LCP 192ms / total 521.6KB<br>Browse LCP 2380ms / total 477KB<br>Block 1 LCP 148ms / total 460.6KB<br>Post LCP 2404ms / total 693.2KB<br>Wallet LCP 2052ms / total 519.1KB<br>Internal market LCP 336ms / total 478.2KB<br>Compose LCP 156ms / total 579.9KB<br>Search LCP 148ms / total 454.9KB |
| local | 341addd0 | 2026-12-03 14:42 | Home LCP 176ms / total 518.1KB<br>Browse LCP 2640ms / total 470.4KB<br>Block 1 LCP 144ms / total 454.2KB<br>Post LCP 2416ms / total 685.3KB<br>Wallet LCP 1904ms / total 512.2KB<br>Internal market LCP 316ms / total 470.1KB<br>Compose LCP 148ms / total 569.7KB<br>Search LCP 144ms / total 448.4KB |
| local | 7fa8d51 | 2026-12-02 10:48 | Home LCP 656ms / total 490.6KB<br>Browse LCP 2432ms / total 456.3KB<br>Block 1 LCP 1296ms / total 434KB<br>Post LCP 2484ms / total 652.6KB<br>Wallet LCP 2024ms / total 492.6KB<br>Internal market LCP 364ms / total 433.2KB<br>Compose LCP 448ms / total 543.7KB<br>Search LCP 344ms / total 428KB |
| local | 39af032 | 2026-12-02 04:54 | Home LCP 152ms / total 491.6KB<br>Browse LCP 2356ms / total 455.8KB<br>Block 1 LCP 48ms / total 433.5KB<br>Post LCP 2592ms / total 645KB<br>Wallet LCP 2136ms / total 492.1KB<br>Internal market LCP 340ms / total 432.7KB<br>Compose LCP 56ms / total 543.2KB<br>Search LCP 336ms / total 427.4KB |
| local | 48a9585 | 2026-12-02 04:27 | Home LCP 676ms / total 491.5KB<br>Browse LCP 2416ms / total 526.7KB<br>Block 1 LCP 1232ms / total 433.4KB<br>Post LCP 2616ms / total 644.9KB<br>Wallet LCP 2148ms / total 492.1KB<br>Internal market LCP 348ms / total 432.7KB<br>Compose LCP 416ms / total 543.1KB<br>Search LCP 328ms / total 427.4KB |
| local | 2538be6 | 2026-12-01 15:20 | Home LCP 740ms / total 482.7KB<br>Browse LCP 2348ms / total 449KB<br>Block 1 LCP 1268ms / total 426.7KB<br>Post LCP 2704ms / total 638.1KB<br>Wallet LCP 1956ms / total 485KB<br>Internal market LCP 380ms / total 425.9KB<br>Compose LCP 460ms / total 536.3KB<br>Search LCP 392ms / total 420.6KB |
| local | 697e035 | 2026-12-01 00:53 | Home LCP 164ms / total 465.1KB<br>Browse LCP 2580ms / total 472.7KB<br>Block 1 LCP 64ms / total 404.2KB<br>Post LCP 2676ms / total 618.2KB<br>Wallet LCP 2108ms / total 465.1KB<br>Internal market LCP 328ms / total 399.3KB<br>Compose LCP 60ms / total 508.8KB<br>Search LCP 316ms / total 403.3KB |

## Commands

```sh
bun run build       # produce dist/spa
bun run perf        # write latest.json, history.jsonl and this dashboard
bun run perf:check  # run the same measurement and fail on budget regressions
```
