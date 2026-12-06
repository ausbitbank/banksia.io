# Performance dashboard

Generated 2026-12-06T02:24:02.877Z from commit `58e9b193` (local).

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
| Home | 80 ms | 192 ms | 0 | 145.900 KB | 249 KB | 56.500 KB | 521.600 KB | 193 |
| Browse | 60 ms | 2380 ms | 0 | 145.900 KB | 207.400 KB | 53.400 KB | 477 KB | 200 |
| Block 1 | 56 ms | 148 ms | 0 | 145.900 KB | 194.900 KB | 49.500 KB | 460.600 KB | 153 |
| Post | 56 ms | 2404 ms | 0.037 | 145.900 KB | 413.400 KB | 58.100 KB | 693.200 KB | 209 |
| Wallet | 56 ms | 2052 ms | 0.029 | 145.900 KB | 238.900 KB | 55.200 KB | 519.100 KB | 204 |
| Internal market | 56 ms | 336 ms | 0.041 | 145.900 KB | 207.300 KB | 53 KB | 478.200 KB | 150 |
| Compose | 56 ms | 156 ms | 0.007 | 145.900 KB | 306.600 KB | 57.200 KB | 579.900 KB | 186 |
| Search | 52 ms | 148 ms | 0.015 | 145.900 KB | 188.700 KB | 50.100 KB | 454.900 KB | 153 |

## LCP element

The gap between FCP and LCP is almost always the first chain read or the first
post image, not the JS shell. This table names the element that actually won.

| Route | LCP | Element |
| --- | ---: | --- |
| Home | 192 ms | `P` |
| Browse | 2380 ms | `IMG q-img__image q-img__image--with-transition q-img__image--loaded https://images.hive.blog/480x0/https://files.peakd.c` |
| Block 1 | 148 ms | `P` |
| Post | 2404 ms | `IMG https://images.hive.blog/p/23KQwnti57stuXpnvnU2ByoTTe7rtyo8v5uYk1kPymfyjguJmftL7537KDU3LSmGFFxDipLuZBrmJzt1NMLvKJPXj` |
| Wallet | 2052 ms | `DIV col-12 text-center full-width account-header account-header--has-cover` |
| Internal market | 336 ms | `P market-intro` |
| Compose | 156 ms | `P` |
| Search | 148 ms | `P` |

Initial bundle snapshot: **195.400 KB gzip**
/ **167.600 KB Brotli** (entry shell and
modulepreloads).

The home shell also carries the pre-warmed snapshot: **8.2 KB Brotli** (37.5 KB JSON). It is HTML transfer, not JS.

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
| `VisualEditor-CatkjNdq.js` | 511.300 KB | 158.600 KB | 134.400 KB |
| `vad-DafIcSxN.js` | 424.900 KB | 114 KB | 83.900 KB |
| `browser-ulOyGavg.js` | 361.700 KB | 139 KB | 117 KB |
| `index-CoCkIv96.js` | 293 KB | 93.200 KB | 79.700 KB |
| `index-vVEFvhmC.css` | 255.400 KB | 44 KB | 35.200 KB |
| `compose-CMxGp_MA.js` | 212.600 KB | 57 KB | 48.300 KB |
| `recovery-Cm1p92F5.js` | 185.300 KB | 51 KB | 42.300 KB |
| `Index-C81NTAMX.js` | 157.200 KB | 43.100 KB | 36.200 KB |
| `harper.worker-C-ikApsY.js` | 145.400 KB | 29.300 KB | 18.500 KB |
| `MainLayout-Bd6w98oS.js` | 123.400 KB | 34.700 KB | 29.800 KB |
| `blogVault-wJw3BS5x.js` | 121.300 KB | 31.600 KB | 27.500 KB |

See [bundle analysis](bundle-analysis.md) for the dependency notes and the W22
changes.

## History

| Run | Commit | Generated | Routes |
| --- | --- | --- | --- |
| local | 58e9b193 | 2026-12-06 02:24 | Home LCP 192ms / total 521.6KB<br>Browse LCP 2380ms / total 477KB<br>Block 1 LCP 148ms / total 460.6KB<br>Post LCP 2404ms / total 693.2KB<br>Wallet LCP 2052ms / total 519.1KB<br>Internal market LCP 336ms / total 478.2KB<br>Compose LCP 156ms / total 579.9KB<br>Search LCP 148ms / total 454.9KB |
| local | 341addd0 | 2026-12-03 14:42 | Home LCP 176ms / total 518.1KB<br>Browse LCP 2640ms / total 470.4KB<br>Block 1 LCP 144ms / total 454.2KB<br>Post LCP 2416ms / total 685.3KB<br>Wallet LCP 1904ms / total 512.2KB<br>Internal market LCP 316ms / total 470.1KB<br>Compose LCP 148ms / total 569.7KB<br>Search LCP 144ms / total 448.4KB |
| local | 7fa8d51 | 2026-12-02 10:48 | Home LCP 656ms / total 490.6KB<br>Browse LCP 2432ms / total 456.3KB<br>Block 1 LCP 1296ms / total 434KB<br>Post LCP 2484ms / total 652.6KB<br>Wallet LCP 2024ms / total 492.6KB<br>Internal market LCP 364ms / total 433.2KB<br>Compose LCP 448ms / total 543.7KB<br>Search LCP 344ms / total 428KB |
| local | 39af032 | 2026-12-02 04:54 | Home LCP 152ms / total 491.6KB<br>Browse LCP 2356ms / total 455.8KB<br>Block 1 LCP 48ms / total 433.5KB<br>Post LCP 2592ms / total 645KB<br>Wallet LCP 2136ms / total 492.1KB<br>Internal market LCP 340ms / total 432.7KB<br>Compose LCP 56ms / total 543.2KB<br>Search LCP 336ms / total 427.4KB |
| local | 48a9585 | 2026-12-02 04:27 | Home LCP 676ms / total 491.5KB<br>Browse LCP 2416ms / total 526.7KB<br>Block 1 LCP 1232ms / total 433.4KB<br>Post LCP 2616ms / total 644.9KB<br>Wallet LCP 2148ms / total 492.1KB<br>Internal market LCP 348ms / total 432.7KB<br>Compose LCP 416ms / total 543.1KB<br>Search LCP 328ms / total 427.4KB |
| local | 2538be6 | 2026-12-01 15:20 | Home LCP 740ms / total 482.7KB<br>Browse LCP 2348ms / total 449KB<br>Block 1 LCP 1268ms / total 426.7KB<br>Post LCP 2704ms / total 638.1KB<br>Wallet LCP 1956ms / total 485KB<br>Internal market LCP 380ms / total 425.9KB<br>Compose LCP 460ms / total 536.3KB<br>Search LCP 392ms / total 420.6KB |
| local | 697e035 | 2026-12-01 00:53 | Home LCP 164ms / total 465.1KB<br>Browse LCP 2580ms / total 472.7KB<br>Block 1 LCP 64ms / total 404.2KB<br>Post LCP 2676ms / total 618.2KB<br>Wallet LCP 2108ms / total 465.1KB<br>Internal market LCP 328ms / total 399.3KB<br>Compose LCP 60ms / total 508.8KB<br>Search LCP 316ms / total 403.3KB |
| local | 80ab748 | 2026-11-30 02:26 | Home LCP 596ms / total 462.1KB<br>Browse LCP 2220ms / total 426.6KB<br>Block 1 LCP 1224ms / total 401.2KB<br>Post LCP 2756ms / total 613.1KB<br>Wallet LCP 2340ms / total 462.1KB<br>Internal market LCP 372ms / total 396.4KB<br>Compose LCP 396ms / total 491.8KB<br>Search LCP 316ms / total 400.3KB |

## Commands

```sh
bun run build       # produce dist/spa
bun run perf        # write latest.json, history.jsonl and this dashboard
bun run perf:check  # run the same measurement and fail on budget regressions
```
