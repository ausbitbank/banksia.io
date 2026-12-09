# Mobile/PWA performance measurement

Generated 2026-12-09T15:12:36.088Z from commit `915a8717` for
decision `2026-12-09-mobile-pwa-polish`. This is a read-only measurement of the existing
production build. No product code, budget or deploy was changed.

## Profile

- Viewport: **390×844**
- CPU: **4× throttle**
- Network: local static server, no simulated latency
- First visit: cold context, service worker blocked
- Return visit: active service worker, route primed once
- Measurement window: 5000 ms after the app mounts

## Routes

### First visit (service worker blocked)

| Route | FCP | LCP | CLS | Overflow | Encoded transfer | Network transfer | Requests |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Home | 160 ms | 160 ms | 0 | 0 | 543.600 KB | 592.500 KB | 203 |
| Post | 304 ms | 304 ms | 0.037 | 0 | 794.700 KB | 849.200 KB | 222 |
| Wallet | 160 ms | 3224 ms | 0.067 | 0 | 565.900 KB | 618.100 KB | 243 |

### Return visit (active service worker)

| Route | FCP | LCP | CLS | Overflow | Encoded transfer | Network transfer | Requests |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Home | 312 ms | 312 ms | 0 | 0 | 1656.400 KB | 0.400 KB | 203 |
| Post | 156 ms | 156 ms | 0.037 | 0 | 2212.100 KB | 0.400 KB | 222 |
| Wallet | 236 ms | 2248 ms | 0.067 | 0 | 1688.700 KB | 0.400 KB | 244 |

Encoded transfer is the compressed response body, matching the existing desktop
budget. Network transfer is what the browser actually fetched; a service-worker
cache hit is close to zero. The budget comparison uses the cold first visit,
which is the worst case.

## LCP element

### First visit

| Route | LCP | Element |
| --- | ---: | --- |
| Home | 160 ms | `P` |
| Post | 304 ms | `IMG lcp-shell http://127.0.0.1:4192/statics/lcp/post.png` |
| Wallet | 3224 ms | `DIV col-12 full-width text-center account-header account-header--has-cover` |

### Return visit

| Route | LCP | Element |
| --- | ---: | --- |
| Home | 312 ms | `P` |
| Post | 156 ms | `IMG lcp-shell http://127.0.0.1:4192/statics/lcp/post.png` |
| Wallet | 2248 ms | `DIV col-12 full-width text-center account-header account-header--has-cover` |

## Journey

First visit: land on Home → open a Post → open the sign-in dialog. The Post was
opened by clicking a post link on Home.

| Step | Time from start |
| --- | ---: |
| Home ready | 1576 ms |
| Post ready | 3382 ms |
| Sign-in dialog visible | 3757 ms |

**Journey total: 3757 ms.** This is the single journey number. The
Post document LCP at the final step was 168 ms, CLS
0, horizontal overflow 0 px. The
verdict below uses the journey total as the journey step's metric because the
decision asks for the scripted journey to be recorded as one number.

## Guardrails

Desktop budgets are read from `docs/performance/budgets.json` and are not
changed by this run. LCP is reported against the Web Vitals poor threshold
(4000 ms) in the verdict below; transfer and CLS are compared with the
existing desktop budget.

| Route | CLS measured / limit | Overflow px | App transfer / budget | Result |
| --- | ---: | ---: | ---: | --- |
| Home | 0 / 0.1 | 0 | 543.600 / 585 KB | pass |
| Post | 0.037 / 0.1 | 0 | 794.700 / 800 KB | pass |
| Wallet | 0.067 / 0.1 | 0 | 565.900 / 720 KB | pass |

## Verdict

**reject.** No route LCP or journey step exceeds the 4,000 ms Web Vitals poor threshold.

Worst step: Journey: Home -> Post -> Sign in at 3757 ms (time to sign-in).
Next worst: Wallet at 3224 ms (LCP).

The kill condition is a route LCP or journey step above 4000 ms. The
proceed condition is exactly one worst step at least 20% over the next worst. A
result between the two is parked rather than widened into a broad mobile pass.
No existing budget was raised.

## Reproduce

```sh
bun run build
bun run perf:mobile
```

The CI job is non-blocking and uploads `docs/performance/mobile-latest.json` and
this page as artifacts. It does not raise a budget or fail the workflow.
