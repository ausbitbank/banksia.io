# Performance dashboard

Generated 2026-12-08T10:10:20.916Z from commit `1ea226c5` (local).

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
| Home | 96 ms | 524 ms | 0 | 146.700 KB | 257.900 KB | 57.500 KB | 532.500 KB | 202 |
| Browse | 76 ms | 2972 ms | 0 | 146.700 KB | 221.100 KB | 54.900 KB | 677.400 KB | 212 |
| Front | 60 ms | 2468 ms | 0.001 | 146.700 KB | 216 KB | 54.200 KB | 487.400 KB | 207 |
| Block 1 | 60 ms | 60 ms | 0 | 146.700 KB | 202.700 KB | 50.300 KB | 470.100 KB | 161 |
| Post | 76 ms | 2620 ms | 0 | 146.700 KB | 426.200 KB | 58.200 KB | 769.800 KB | 217 |
| Wallet | 76 ms | 2252 ms | 0.018 | 146.700 KB | 255.900 KB | 56.900 KB | 694.200 KB | 242 |
| Internal market | 60 ms | 60 ms | 0 | 146.700 KB | 183.600 KB | 48.800 KB | 449.600 KB | 146 |
| Compose | 64 ms | 64 ms | 0.008 | 146.700 KB | 325.800 KB | 58.800 KB | 601.700 KB | 198 |
| Search | 60 ms | 340 ms | 0 | 146.700 KB | 198 KB | 50.900 KB | 466 KB | 161 |

## LCP element

The gap between FCP and LCP is almost always the first chain read or the first
post image, not the JS shell. This table names the element that actually won.

| Route | LCP | Element |
| --- | ---: | --- |
| Home | 524 ms | `P wrapped-banner__text` |
| Browse | 2972 ms | `IMG q-img__image q-img__image--with-transition q-img__image--loaded https://images.hive.blog/480x0/https://i.ecency.com/` |
| Front | 2468 ms | `A` |
| Block 1 | 60 ms | `P` |
| Post | 2620 ms | `IMG https://images.hive.blog/p/23KQwnti57stuXpnvnU2ByoTTe7rtyo8v5uYk1kPymfyjguJmftL7537KDU3LSmGFFxDipLuZBrmJzt1NMLvKJPXj` |
| Wallet | 2252 ms | `DIV col-12 full-width text-center account-header account-header--has-cover` |
| Internal market | 60 ms | `P` |
| Compose | 64 ms | `P` |
| Search | 340 ms | `P page-intro` |

Initial bundle snapshot: **196.800 KB gzip**
/ **168.700 KB Brotli** (entry shell and
modulepreloads).

The home shell also carries the pre-warmed snapshot: **8.7 KB Brotli** (38.5 KB JSON). It is HTML transfer, not JS.

## Budgets

`docs/performance/budgets.json` is enforced by `bun run perf:check` in CI.
The 2026-12-22 W224–W229 batch raised the shared route shell and route chunks
by about 7–10 KB: the new pages remain lazy route chunks, while the expanded
navigation and route manifest add to the shared shell. Budgets were
re-baselined with roughly 10 KB headroom rather than shrinking the feature
surface.

| Route | Initial JS KB | Route JS KB | CSS KB | Total KB | LCP ms | CLS |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Home | 165 | 289 | 60 | 585 | 2500 | 0.1 |
| Browse | 165 | 253 | 60 | 700 | 4200 | 0.1 |
| Front | 165 | 252 | 60 | 560 | 4200 | 0.1 |
| Block 1 | 165 | 210 | 60 | 540 | 2500 | 0.1 |
| Post | 165 | 477 | 60 | 800 | 3500 | 0.1 |
| Wallet | 165 | 287 | 60 | 720 | 3500 | 0.1 |
| Internal market | 165 | 215 | 60 | 520 | 2000 | 0.1 |
| Compose | 165 | 380 | 60 | 660 | 2000 | 0.1 |
| Search | 165 | 238 | 60 | 520 | 2000 | 0.1 |

## Largest chunks

| Asset | Raw | gzip | Brotli |
| --- | ---: | ---: | ---: |
| `asr.worker-UbNCP7Mf.js` | 535.600 KB | 153 KB | 125.700 KB |
| `VisualEditor-BxxRkpyg.js` | 511.400 KB | 158.700 KB | 134.500 KB |
| `vad-DafIcSxN.js` | 424.900 KB | 114 KB | 83.900 KB |
| `browser-ulOyGavg.js` | 361.700 KB | 139 KB | 117 KB |
| `index-BTQm03eU.js` | 296.300 KB | 94.100 KB | 80.500 KB |
| `index-yKG8tbJy.css` | 259.300 KB | 44.300 KB | 35.400 KB |
| `compose-B9EgIk-A.js` | 216.700 KB | 57.200 KB | 48.400 KB |
| `recovery-DIcBF6Wj.js` | 185.300 KB | 51 KB | 42.400 KB |
| `Index-Cj-g9Q4_.js` | 157.500 KB | 43.100 KB | 36.200 KB |
| `harper.worker-C-ikApsY.js` | 145.400 KB | 29.300 KB | 18.500 KB |
| `MainLayout-BWkxLjIb.js` | 124.400 KB | 35.100 KB | 30 KB |
| `blogVault-BH5G8cjZ.js` | 124.400 KB | 32.600 KB | 28.400 KB |

See [bundle analysis](bundle-analysis.md) for the dependency notes and the W22
changes.

## History

| Run | Commit | Generated | Routes |
| --- | --- | --- | --- |
| local | 1ea226c5 | 2026-12-08 10:10 | Home LCP 524ms / total 532.5KB<br>Browse LCP 2972ms / total 677.4KB<br>Front LCP 2468ms / total 487.4KB<br>Block 1 LCP 60ms / total 470.1KB<br>Post LCP 2620ms / total 769.8KB<br>Wallet LCP 2252ms / total 694.2KB<br>Internal market LCP 60ms / total 449.6KB<br>Compose LCP 64ms / total 601.7KB<br>Search LCP 340ms / total 466KB |
| local | 74693888 | 2026-12-06 13:21 | Home LCP 508ms / total 524KB<br>Browse LCP 2868ms / total 479.1KB<br>Block 1 LCP 1196ms / total 463KB<br>Post LCP 2428ms / total 695.4KB<br>Wallet LCP 1820ms / total 528.6KB<br>Internal market LCP 352ms / total 480.6KB<br>Compose LCP 392ms / total 582.1KB<br>Search LCP 316ms / total 457.4KB |
| local | 58e9b193 | 2026-12-06 02:24 | Home LCP 192ms / total 521.6KB<br>Browse LCP 2380ms / total 477KB<br>Block 1 LCP 148ms / total 460.6KB<br>Post LCP 2404ms / total 693.2KB<br>Wallet LCP 2052ms / total 519.1KB<br>Internal market LCP 336ms / total 478.2KB<br>Compose LCP 156ms / total 579.9KB<br>Search LCP 148ms / total 454.9KB |
| local | 341addd0 | 2026-12-03 14:42 | Home LCP 176ms / total 518.1KB<br>Browse LCP 2640ms / total 470.4KB<br>Block 1 LCP 144ms / total 454.2KB<br>Post LCP 2416ms / total 685.3KB<br>Wallet LCP 1904ms / total 512.2KB<br>Internal market LCP 316ms / total 470.1KB<br>Compose LCP 148ms / total 569.7KB<br>Search LCP 144ms / total 448.4KB |
| local | 7fa8d51 | 2026-12-02 10:48 | Home LCP 656ms / total 490.6KB<br>Browse LCP 2432ms / total 456.3KB<br>Block 1 LCP 1296ms / total 434KB<br>Post LCP 2484ms / total 652.6KB<br>Wallet LCP 2024ms / total 492.6KB<br>Internal market LCP 364ms / total 433.2KB<br>Compose LCP 448ms / total 543.7KB<br>Search LCP 344ms / total 428KB |
| local | 39af032 | 2026-12-02 04:54 | Home LCP 152ms / total 491.6KB<br>Browse LCP 2356ms / total 455.8KB<br>Block 1 LCP 48ms / total 433.5KB<br>Post LCP 2592ms / total 645KB<br>Wallet LCP 2136ms / total 492.1KB<br>Internal market LCP 340ms / total 432.7KB<br>Compose LCP 56ms / total 543.2KB<br>Search LCP 336ms / total 427.4KB |
| local | 48a9585 | 2026-12-02 04:27 | Home LCP 676ms / total 491.5KB<br>Browse LCP 2416ms / total 526.7KB<br>Block 1 LCP 1232ms / total 433.4KB<br>Post LCP 2616ms / total 644.9KB<br>Wallet LCP 2148ms / total 492.1KB<br>Internal market LCP 348ms / total 432.7KB<br>Compose LCP 416ms / total 543.1KB<br>Search LCP 328ms / total 427.4KB |
| local | 2538be6 | 2026-12-01 15:20 | Home LCP 740ms / total 482.7KB<br>Browse LCP 2348ms / total 449KB<br>Block 1 LCP 1268ms / total 426.7KB<br>Post LCP 2704ms / total 638.1KB<br>Wallet LCP 1956ms / total 485KB<br>Internal market LCP 380ms / total 425.9KB<br>Compose LCP 460ms / total 536.3KB<br>Search LCP 392ms / total 420.6KB |

## Commands

```sh
bun run build       # produce dist/spa
bun run perf        # write latest.json, history.jsonl and this dashboard
bun run perf:check  # run the same measurement and fail on budget regressions
```
