# Dashboard UX and widget review

Date: 2026-12-03
Status: analysis and proposal; the first phase is implemented in
[`W181`](workstreams/W181-dashboard-first-screen.md)
Scope: the home dashboard at `/` — `src/pages/Index.vue`,
`src/components/dashboard/*`, `src/components/Home*.vue`,
`src/services/dashboard*.js`.

> **Implementation status (2026-12-03):** the public/account split, the
> rebalanced public default, the neutral signed-in starter, the pulse bar,
> guest sign-in CTAs, the empty-layout state, draft-aware reset, the network
> header/freshness/poll, the notification unread badge, template hints and the
> below-fold deferral pass are implemented. The logged-out default uses the
> lighter full-width network strip; signed-in users get the richer personal
> pulse bar. The read-only "needs attention" card ships in
> [`W184`](workstreams/W184-dashboard-attention-card.md), the getting-started
> checklist in [`W185`](workstreams/W185-dashboard-getting-started.md) and the
> content-browser source picker in
> [`W186`](workstreams/W186-content-browser-settings.md). See
> [`W181`](workstreams/W181-dashboard-first-screen.md). The per-persona picker,
> layout sync and the remaining widget upgrades are still open.

---

## 1. Executive summary

The dashboard platform is already stronger than most Hive clients: 36 widget
types, a 12-column layout model, persona templates, named layouts, share
strings, lazy/deferred widget bodies, a build-time home snapshot and honest
guest/stale/error states. The gap is not infrastructure. It is **the first
impression, personalisation and actionability**.

The ten changes with the highest return:

1. **Fix the first screen.** The built-in `rows` layout puts a 10-row witness
   list beside the block and market cards, so large parts of two of the three
   columns are empty. The first screen should be a short, balanced "chain
   pulse" plus two live cards.
2. **Stop shipping one default for everybody.** Logged-out visitors and
   signed-in users have different jobs. Split `DEFAULT_LAYOUT` into a public
   default and an account starter, then offer a first-run person picker.
3. **Make the logged-out default public-first.** It currently includes
   `@ausbitbank` and `hive-139531` feeds but omits the strongest public cards
   (news digest, community spotlight, trending tags, HBD peg, network stats).
4. **Add an "attention" card.** The research already identified "what needs my
   attention?" as the highest-retention question. The data exists across
   notifications, wallet actions, governance and account safety, but the user
   has to visit four cards to answer it.
5. **Add a pulse bar.** A single-row strip of chain and account vitals gives the
   page a strong, dense, live first impression without duplicating full cards.
6. **Make templates guest-aware and previewable.** Several presets (Creator,
   Witness, Community, Trader) contain account widgets; a guest who picks one
   gets a page of login prompts. Templates need a preview, a "recommended"
   label and a guest-safe variant.
7. **Give empty and guest states a next action.** Guest cards say "log in" but
   offer no sign-in button; an empty layout renders nothing.
8. **Unify card headers and freshness.** One widget (`network`) has no title at
   all; refresh, last-updated and stale notices vary by card.
9. **Reduce mobile height.** On mobile the default stacks the 10-row witness
   list before any feed. Limits and ordering should assume a phone first.
10. **Do not treat all widgets as equal.** Some are daily (vitals, attention,
    notifications, wallet actions); some are weekly (governance, delegations);
    some are diagnostic (Magi, node health). Defaults and density should
    reflect that.

The rest of this document expands the findings, gives a per-widget review, a
prioritised new-widget list and concrete layout blueprints for each persona.

---

## 2. What exists today

| Area | Current state |
| --- | --- |
| Catalogue | 36 widget types in five categories: Network, Markets, Governance, Community, Your account |
| Layout | 12-column grid; widths `quarter`, `third`, `half`, `twoThirds`, `full`; max 20 widgets |
| Tiling | `rows` (default) and `masonry`; masonry falls back to one column below 800px |
| Templates | Everyday, Creator, Witness, Trader, Community, Governance, Developer; all masonry |
| Persistence | Per-account and guest `localStorage`; up to 20 named layouts; `HIVE-DASH-1.*` share strings |
| Editing | Draft/save/cancel, drag and keyboard reorder, width steps, auto-optimise, import/export |
| Performance | Home snapshot, async chunks for most newer widgets, deferred bodies for expensive widgets, visibility-aware pollers. Six older non-default widgets are still statically imported. |
| States | Guest, loading, ready, stale, error; implementations are not fully consistent |
| Safety | Account widgets are read-only by default; active actions are opt-in and queue through the signing queue |

The built-in layout (unchanged since W39) is:

```
block (third) | market (third) | witnesses (third, limit 10)
posts trending (half) | posts @ausbitbank (half)
posts hive-139531 (full, cards, body, 5-minute poll)
```

The logged-in starter layout is offered once:

```
wallet | myWitness | witnessHealth | posts | network | block | market
```

It assumes the user runs a witness, which is true for only a small minority of
accounts.

---

## 3. Findings

### F1. The first row is visually broken

`DEFAULT_LAYOUT` uses `rows`. The witness card with `limit: 10` is roughly
500–600px tall; the block card is ~440px and the market card ~330px. Because a
row is as tall as its tallest card, the block and market columns leave large
empty areas. The published `docs/screenshots/blog/01-home-dashboard.webp`
shows this clearly.

At a 1440×900 viewport, the user sees one useful card, one card with a large
gap under it, and a very long witness list. On mobile the same 10 rows come
before any post feed.

**Recommendation:** for the default, either use `masonry`, or make the first
row three short cards, or add a full-width pulse/network strip above a
two-card row. Do all three presets and the default with a "first row must be
balanced" rule.

### F2. One default cannot serve guests and signed-in users

`resolveDashboard()` returns the same `DEFAULT_LAYOUT` for guests and for a
signed-in account with no saved layout. The dashboard's own research says the
audience splits into readers, creators, witnesses, traders, community leaders,
governance participants and developers.

**Recommendation:** introduce three constants:

- `PUBLIC_DEFAULT_LAYOUT` — public cards only, optimised for curiosity and
  first impression;
- `ACCOUNT_STARTER_LAYOUT` — neutral signed-in starter (vitals, wallet,
  notifications, posts, news);
- `PERSONA_PRESETS` — the existing gallery plus Reader and Vault/merchant.

The account starter is offered, never forced. A customised layout is never
replaced.

### F3. The public default is not public-first

The strongest public widgets are missing from the default:

- HBD peg and yield (`hbd`)
- Network stats (`network`)
- Hive news digest (`newsDigest`)
- Community spotlight (`communitySpotlight`)
- Trending tags (`trendingTags`)
- Governance watch (`governance`)

Meanwhile two of the three post feeds are a specific account (`@ausbitbank`)
and a specific community (`hive-139531`). For a first-time visitor that reads
as the site owner's personal home page, not "Hive at a glance".

**Recommendation:** the logged-out default should use `trending` + `newsDigest`
+ `communitySpotlight` and at most one site/community feed. Move
`@ausbitbank` to the signed-in Creator/Community presets.

### F4. Templates are not guest-aware

`DashboardCustomiseBar` renders `DASHBOARD_PRESETS` unconditionally. Creator,
Witness, Community and Trader include account widgets (`vitals`,
`creatorStats`, `walletActions`, `notifications`, `wallet`, `myWitness`). A
guest selecting one gets a dashboard of lock states.

**Recommendation:** annotate presets with `requiresAccount` cards, show a
"sign in to unlock these cards" note, and either disable account presets for
guests or build a guest-safe variant that swaps account cards for public
equivalents. Do not hide the gallery; use it as a reason to sign in.

### F5. Template discovery is buried and uninformative

Templates appear only inside Customise → Layouts, as a text menu item with an
icon and one sentence. There is no thumbnail, no preview of the first screen,
no "new" or "recommended" marker, and no explanation of what the user will
see.

The setup prompt still says "Creator, Witness, Trader or Community templates"
although there are now seven.

**Recommendation:** a layout gallery sheet with a 12-column wireframe preview,
the first three cards, a "Needs sign-in" badge, one-tap "Preview" (loads the
draft) and "Use layout". Add "Recommended for you" based on light account
signals. Keep the existing draft semantics so nothing is saved until the user
presses Save.

### F6. Guest states are dead ends

`DashboardWidgetState` and `DashboardWidgetShell` both explain that a widget
needs an account, but neither offers a sign-in action. The shell text says
"Log in to see your own numbers" and stops.

**Recommendation:** add a primary "Sign in" link to `/start#signing-in` in both
guest states, and keep "The dashboard stays saved to this browser" as the
secondary line. For a widget with a public equivalent (e.g. wallet vs public
account watchlist), suggest that instead.

### F7. Empty layout has no state

`Index.vue` always renders `DashboardGrid`. If the user removes every widget,
the page is header plus blank space. There is no "Add your first widget"
affordance outside edit mode.

**Recommendation:** when `widgets.length === 0` and not editing, render a
friendly empty state with "Add a widget", "Start from a template" and "Reset
to default". The same empty state should appear if every stored widget is
unknown after a schema change.

### F8. `Reset to default` is destructive and outside the draft model

`resetToDefault()` calls `store.resetDashboard()` and exits edit mode
immediately. Every other layout change is a draft that the user can cancel.
Reset also has no confirmation while delete-layout does.

**Recommendation:** make Reset a draft operation (`draft = buildLayout(...)`),
so it is undoable with Cancel. If it stays immediate, add a confirmation that
names what will be lost.

### F9. The network card has no identity and no refresh

`WidgetNetworkStats` is the only dashboard card without a `home-panel__head`.
The shell sets `hide-header: true`, so the card renders four tiles and a footer
with no title, no category, no refresh button. The registry also marks it
`live: true`, but the component only loads on mount; it relies on viewport
recycling rather than a timer.

**Recommendation:** give it the standard header ("Network"), a refresh button
and a last-updated/stale notice; either poll while visible or drop the `live`
flag. Do not duplicate the block card's head block if a pulse strip ships.

### F10. Card chrome and header ownership are inconsistent

The default `Home*Card` components render their own `<q-card>` and
`home-panel__head` inside the dashboard's `<q-card>` shell. The result is
nested cards, duplicate borders/backgrounds and a header contract where the
shell hides its own title for every widget. `network` is the exception that
proves the rule. Several widgets have a refresh in the header, some only in the
footer, some both, and some have no manual refresh.

**Recommendation:** make the shell own chrome and the header, or make every
widget own both consistently — not a mix. Standardise the header contract:
category eyebrow, title, optional count/badge, refresh, overflow menu. Allow a
per-instance display title ("My blog", "HiveDevs") because two `posts` cards
currently both read "Trending".

### F11. Freshness and provenance are inconsistent

Some cards show `via CoinGecko · a few seconds ago`, some show a stale notice,
some show neither. The user cannot tell whether a number is live, a snapshot,
or a local baseline. This is especially important for portfolio, community
growth, follower growth and accountability, which are explicitly local
baselines.

**Recommendation:** one `DataNotice`/freshness pattern with three states:
live (updated-at), cached/snapshot (age + "showing saved data"), and local
baseline ("tracking since …"). Put it in the header or footer, not both.

### F12. The page has no personal greeting or action summary

`Index.vue` is identical for every visitor. A signed-in user is not greeted,
not told that rewards are claimable, and not told that a proposal vote expires
tomorrow unless they scroll to the relevant card.

**Recommendation:** add a signed-in greeting line and an aggregated attention
count in the header or pulse bar. This is the highest-value "dashboard" idea in
the research and it uses data the app already reads.

### F13. Mobile is an afterthought in the defaults

The grid collapses to one column below 800px. That is correct, but the default
order and limits are desktop-shaped: witnesses 10, three feed bodies above the
fold, no compact variants. Presets look better because they use masonry, but
they still stack in their desktop order.

**Recommendation:** define mobile priority explicitly. At minimum: lower
limits, `list` instead of `cards` for feeds, `compact` for block/market, and
short cards before long lists. Consider optional per-widget `hideOnMobile`
and a separate `mobileOrder` later; do not build a second layout engine.

### F14. Layouts do not follow the user across devices

Layouts live only in `localStorage` (`hive:dashboard:v1:<scope>`). Named
layouts and share strings help, but signing in on a new browser starts from the
built-in default.

**Recommendation:** opt-in sync of the **layout structure only** (types,
widths, ordering, non-private display settings). Do not put watchlists, price
targets or private preferences in public account metadata. For those, use the
Vault or keep them local. A "Copy layout to another browser" share string
already exists and should stay as the no-storage fallback.

### F15. Widget import/deferral discipline is inconsistent

Most newer widgets are async chunks, which is good. But six non-default widgets
are still statically imported by `DashboardGrid` (`wallet`, `myWitness`,
`witnessHealth`, `notifications`, `operations`, `network`), so they are in the
home bundle even for visitors who never add them. At the same time, the three
default post feeds are not `defer`, so all three bodies mount and fetch on
first paint even though two are below the fold. The home snapshot does cover
all three default feeds, so the built-in default is cheaper than it looks, but
a customised or new default loses that benefit and still mounts every feed body
immediately.

**Recommendation:** move the remaining non-default widgets behind
`defineAsyncComponent`, then add per-instance/position-based deferral or mark
below-fold feed instances `defer: true`. Recheck the home route budget after
any change.

---

## 4. Widget-by-widget review

Legend: **Keep** = already good; **Next** = highest-value improvement.

### Network

| Widget | Keep | Next |
| --- | --- | --- |
| **Live block** | Live head follower, previous/next, producer, tx/op mix, snapshot fallback, honest stale state | Auto-compact below `half`; pause polling on hover/focus; show "behind head" when browsing history; quick peek at the largest transaction |
| **Network stats** | Useful chain numbers; shared props cache | Add header/title, refresh, updated-at; remove duplicate head block if pulse ships; HBD debt gauge; poll while visible or drop `live` |
| **Node health** | Active node, latency, failures, head, version, optional L2 probes | Latency sparkline from `nodeHistory.latencySummary`, sample count, "switch node" action, beacon/version badges |
| **Magi network** | Head, version, witnesses, contracts, DEX prices | Contract search/quick links; health indicator; sort tokens by value/volume |

### Markets

| Widget | Keep | Next |
| --- | --- | --- |
| **Coin prices** | Coin search, sparklines, forex, sats label, snapshots, accessible rows | Drag-order coins; 24h volume; hide zero/empty rows; a "movers" mode; link rows to price alerts; unify the in-card tune button with Configure (currently only shown when unconfigured) |
| **HBD peg & yield** | Peg vs median, APR, debt ratio, print rate, haircut distance, projection | Add personal HBD savings + accrued interest when signed in; a small debt-ratio gauge; conversion/savings and stabilizer CTAs; let the projection amount persist per account |
| **Hive-Engine watchlist** | Symbols, 24h change, volume, optional balances, token links | LP positions, order-book depth, sort by value/change, total L2 value, quick trade link |
| **Price alert** | Clear target/direction/distance, live price | Multiple alerts; browser/in-page notification delivery (opt-in); alert history; distance trend; target presets |

### Governance

| Widget | Keep | Next |
| --- | --- | --- |
| **Top witnesses** | Rank, HP, version, health icon, pin/highlight, snapshot | Draw the top-20 cut-off; approval share and voter count; filter unhealthy; version distribution; a clear "vote" CTA |
| **My witness** | Rank, gap to #20, progress, missed blocks, feed age | Voter churn/recent votes; missed-block trend; do not put this in a default for non-witnesses |
| **Witness health** | Votes used, weight, healthy/warning/critical counts | Explain each warning inline; show the specific unhealthy votes; refresh; link to review |
| **Witness round** | Current producer, next producers, optional highlight | Round progress/countdown; missed blocks in this round; "your slot"; auto-refresh while visible |
| **Governance watch** | DHF budget/committed/headroom, expiring, watchlist, vote expiry | New/changed-proposal indicator; "my votes" summary; funding deltas; watchlist alerts; direct proposal links (already) and a clear vote CTA |

### Community

| Widget | Keep | Next |
| --- | --- | --- |
| **Content browser** | Any feed/reference, list/compact/cards, sort toggle, body preview, my-communities source, polling | Deduplicate across multiple instances; a guided source picker instead of raw paths; a "For you" source (follows + communities); saved/read state; auto-compact below `half`; clamp body length |
| **Community pulse** | One/mine modes, stats, role, top post, NSFW state | Growth deltas; pending moderation count; join/leave; more than three "mine" cards; pick a non-dev default community |
| **Community growth** | Local baseline deltas for subscribers/authors/pending | A sparkline/chart; baseline age; compare against chain-wide totals; make "local only" unmissable |
| **Trending tags** | Rank, posts/comments, payouts, links | Follow/mute tags; NSFW filter; "my tags"; sort by posts/rewards |
| **Community spotlight** | Deterministic daily pick, NSFW filtered, no server cost | "Why this community"; join/preview; skip/another; interest-aware selection |
| **Hive news digest** | Curated accounts, dedupe, bounded list, explicit "curated not editorial" | Topic/source filters; read state; show source mix; keep the transparency note visible |

### Your account

| Widget | Keep | Next |
| --- | --- | --- |
| **My wallet** | Portfolio, L2/Magi, forex, pending rewards, price provenance | Pending-action badge; hide zero balances; allocation breakdown; 24h P&L; HBD savings interest; claim CTA |
| **Wallet actions** | Pending power-down/savings/conversions/orders/rewards/interest; read-only by default; opt-in actions with authority and queue | Priority/due-now sort; "claim all" that queues each operation; reminders; badge on the wallet card; filter by section |
| **Account vitals** | VP, downvote, RC, vote value, effective HP, recharge labels, polling | RC delegation status; recharge sparkline; vote value at several weights; threshold warnings; link to RC tools |
| **Notifications** | Recent items, categories, unread count, inbox link | Filters; mark read; inline reply; grouping; browser notifications opt-in; unread badge in the card header |
| **Live operations** | Account/custom filters, live polling, Magi merge, block links | Pause/resume; "new since last view" marker; filter chips; copy tx/JSON; CSV export |
| **Creator stats** | Reward windows, APR, pending payouts, top post, truncation notes | Trend chart; per-post table; "comments to reply"; posting streak; follower conversion; best-time hint |
| **Portfolio trend** | Current value, local baseline, public price history, explicit not-P&L note | True cost basis/P&L (or a clear "needs history" state); allocation; 90/365-day windows; HBD interest |
| **Delegations** | Outgoing always, incoming reconstructed + verified, effective HP | RC delegations; return/APR context; quick delegate/undelegate; clearer "not found" caveat |
| **Drafts & queue** | Local drafts, oldest draft, queue counts, resume links | Scheduled-publish countdown; reminder due; word count; "resume where you left off" |
| **Account watchlist** | Reputation, HP, balances, authority-change alerts, baselines | Recent activity; sort; follow/unfollow; more than 10 accounts; filter balance/alert types |
| **Follower growth** | Followers/following, local baseline, honest "tracking starts now" | Small chart; new-follower list; milestones; better baseline source if follow history is available |
| **Account safety** | Warning-only, per-source provenance, failed list = not checked | Last checked/recheck all; a quick account switch for the checked name; "report a false positive"; keep non-punitive wording |
| **Accountability view** | Contextual reward ratio, sources, limitations, opt-in | Plain-language explainer; window comparison; export; keep it explicitly not a score |
| **Lightning balance** | Read-only session, expiry, fiat value, no token display | Top-up QR; recent keepsats activity; session renewal CTA; clearer "custodial" wording |

---

## 5. Cross-widget improvements

1. **Per-instance display title.** Two post widgets both say "Trending". Add a
   `displayTitle` setting common to every widget ("My blog", "HiveDevs",
   "Rewards"). Store it with the instance, sanitise it like other text.
2. **Badges.** Notifications unread, wallet pending actions, governance
   expiring, drafts due, authority changes. Badges must be optional so the
   dashboard does not become noisy.
3. **Density.** Add `compact`/`comfortable` or `S/M/L` height for cards, and
   auto-compact when the instance is `third` or narrower. Today many widgets
   have a per-type `compact`, but there is no consistent control.
4. **Collapse.** A view-mode "collapse to header" state persisted per instance
   lets a 15-widget dashboard stay usable without deleting cards.
5. **Refresh all / pause.** One dashboard-level refresh and one "pause live
   updates" switch. Show a small "live" indicator when any poller is active.
6. **Freshness.** One pattern for live, snapshot and local-baseline data (see
   F11). Every card should be able to answer "how old is this?".
7. **Actions.** Every card should have one primary next action and one escape
   hatch to its owning page. Avoid dead-end cards.
8. **Guest CTA.** Every guest state gets a sign-in link, not just text.
9. **Empty/error/partial.** Standard wording and spacing. A failed source must
   not look like an empty result ("not checked" is not "clear").
10. **View-mode overflow menu.** A small "…" on each card to configure, hide or
    open its page without entering full edit mode.
11. **Keyboard and screen reader.** Keep the current focus/reorder support;
    ensure any new card has one `h2`, no duplicate headings and a live region
    for async state changes. Masonry can place a later card visually above an
    earlier one; axe will not catch that, so verify the visual reading order of
    every preset.
12. **Duplicate, reset and move-to-end.** Add "Duplicate widget" (clone type,
    width and settings), "Reset this widget" and "Move to top/bottom" to the
    overflow menu. Two post widgets with different feeds are a normal setup,
    but the only way to create one today is to re-enter every setting.
13. **Performance contract.** New widgets must be async chunks, declare
    `defer` when expensive, declare `live` only if they really poll, and reuse
    `chainData`/shared caches. No unbounded lists. No background polling when
    the card is off-screen.

---

## 6. New widget opportunities

Priority is about daily value and data readiness, not novelty.

### P0 — build first

| Widget | Job | Existing data / services | Why now | Effort |
| --- | --- | --- | --- | --- |
| **Pulse bar** | One-row chain + account status: HIVE, HBD peg, block, participation, VP, RC, claimables | `chainData`, `prices`, `accountVitals`, `walletActions` summaries | Fixes the first impression and gives a dense, impressive top strip without another tall card. Guest and signed-in variants. | M |
| **Needs attention** | 0–5 prioritized actions: claim rewards, unread notifications, votes expiring, power-down, authority change, due draft | `notifications`, `walletActions`, `governanceWatch`, `accountWatchlist`, `drafts`, `securityNotifications` | Directly answers the research's highest-retention question. Read-only; each row links to the action. | M |
| **Getting started** | Checklist for a new account: profile, key backup/age, first post, follow 3, join a community, RC status | `accountOnboarding`, `keyAge`, `drafts`, `accountVitals`, `followOps` | New-user retention; no new backend. Can reuse `checklistPrefs`. | S/M |

### P1 — next wave

| Widget | Job | Existing data / services | Persona |
| --- | --- | --- | --- |
| **Security & recovery** | Key-age warnings, authority fingerprint, active recovery request, recent security alerts | `keyAge`, `authority`, `authorityFingerprint`, `accountRecovery`, `recoveryBaseline`, `securityNotifications` | All signed-in users; high trust value |
| **Recurring payments** | Outgoing recurring transfers/memberships, next due, monthly equivalent, cancel via queue | `walletRecurring`, `wallet`, `entitlements` | Creators, Vault members, subscribers |
| **Moderation queue** | Pending reports, muted authors, moderation activity, community roles | `communityModeration`, `communityModerationAnalytics`, `communityRoles` | Community leaders/moderators |
| **Market movers / internal market** | Watchlist gainers/losers, internal-market spread/depth, Hive-Engine movers | `market`, `hiveMarket`, `hiveEngine`, `prices` | Traders |
| **Vault earnings / next step** | Pending grants, subscribers, revenue, next setup action, relay status | `vaultDashboard`, `entitlements`, `vaultActivity`, `vaultRelay` | Vault creators |
| **Shop orders** | New orders, fulfilment state, recurring memberships, revenue | `shopOrders`, `shopSeller` | Merchants |
| **Node latency trend / version adoption** | Latency sparkline, sample count, witness version distribution, hardfork readiness | `nodeHistory`, `witnesses` | Developers, witnesses |
| **Witness voters** | Recent votes, voter churn, approval trend | `witnessVoters`, witness list | Witnesses |
| **DHF proposal activity** | New/changed/funded proposals, funding deltas, deadline changes | `proposals`, `governance`, `governanceHistory` | Governance participants |
| **Saved searches / reading list** | Saved queries with new-result counts; local bookmarks | `savedSearches`, `unifiedSearch`; new local storage | Power readers |
| **Shorts feed** | Latest Snaps/Waves/Threads/DBuzz posts | `shortForm`, feed services | Discovery / younger users |
| **HBD savings personal** | My savings, accrued interest, projected payout, top-up CTA | `wallet`, `hbdPeg`, `hiveOperations` | Savers |
| **Blog status / relay health** | Custom domain/TLS, blog host, relay health, access expiry | `blogHost`, `customDomains`, `vaultRelay`, `vaultRelayProvider` | Blog owners, Vault operators |
| **POS / Lightning activity** | Today's sales, recent receipts, keepsats activity | `pos`, `lightning`, `keepsats`, `v4vapp` | Merchants |
| **Badges / achievements** | HiveBuzz/PeakD badges, milestones | `badges` | Fun, lower priority |

### Deliberately not proposed

- A second full wallet or market page inside a card. Widgets should compress and
  link, not duplicate.
- A general-purpose chat/DM card. There is no native Hive DM service in this
  codebase, and inventing one is a separate product.
- A "reputation score" or ranking card. The accountability work is explicitly
  contextual and should stay that way.
- Anything that signs or broadcasts from the dashboard automatically.

---

## 7. Default layout blueprints

### Principles

1. **First screen is a promise.** The top 12 columns must show meaningful live
   data and fit in roughly 300–400px. No 10-row lists in the first row.
2. **One clear primary strip.** A pulse or network strip, then two or three
   cards. The user should not have to parse five competing card styles.
3. **Public first, personal second.** Guests get the public dashboard. Signed-in
   users get personal cards only after they choose them or sign in.
4. **Actions before feeds.** On a phone, "what needs me" should come before
   "what can I read".
5. **Masonry for mixed heights.** Presets should stay masonry; the built-in
   default should not use `rows` with mismatched card heights.
6. **No forced personalisation.** A customised layout is never overwritten.
7. **Every card has a next step.** The card links to the page that owns the
   detail.
8. **Mobile limits are part of the layout.** A preset is not finished until its
   phone order and limits are defined.

### 7.1 Logged-out visitor — "Hive now"

Goal: show that the chain is alive and that there is something worth reading,
without asking for an account.

| Order | Widget (width) | Notes |
| --- | --- | --- |
| 1 | `pulse` (full) | If pulse is not built yet, use `network` (full) with a proper header and refresh |
| 2 | `market` (half) | 4 coins, sparklines, no compact |
| 3 | `newsDigest` (half) | 4–5 curated posts |
| 4 | `posts` trending (half) | `list`, limit 4, no body |
| 5 | `block` (half) | `compact: true` |
| 6 | `communitySpotlight` (third) | Daily pick |
| 7 | `trendingTags` (third) | Limit 6 |
| 8 | `hbd` (third) | Peg, APR, debt; no projection by default |
| 9 | `governance` (full) | Limit 3, budget on, vote expiry on |
| 10 | `witnesses` (full) | Limit 5, health on |

Desktop first screen: pulse + market/news + start of posts/block. Mobile order:
pulse, market, block, posts, news, spotlight, tags, hbd, governance,
witnesses. Mobile limits: market 4, posts 3, news 3, tags 5, witnesses 5.

Why this beats today: no `@ausbitbank`/`hive-139531` assumption, uses the
strongest public cards, and the first row is short and balanced.

Implementation note: W181 ships the network strip instead of the pulse bar on
the logged-out surface, keeps HBD, and moves governance to the templates so the
home route stays inside its JS/CSS budget. The signed-in starter uses the pulse
bar.

### 7.2 New signed-in account — "Getting started"

Goal: get to a first post, a first follow and a safe account.

| Order | Widget (width) |
| --- | --- |
| 1 | `gettingStarted` (full) |
| 2 | `vitals` (half) |
| 3 | `wallet` (half) |
| 4 | `posts` myCommunities (half, list, limit 5) |
| 5 | `newsDigest` (half) |
| 6 | `communitySpotlight` (third) |
| 7 | `trendingTags` (third) |
| 8 | `hbd` (third) |
| 9 | `notifications` (full) |

If the checklist widget is not ready, replace it with `vitals` full and move
`wallet` to the second row. Do not include `myWitness`, `witnessHealth`,
`delegations` or `keRatio` here.

### 7.3 Everyday reader / curator

Goal: "what happened, what needs me, what should I read?"

| Order | Widget (width) |
| --- | --- |
| 1 | `pulse` (full) or `vitals` (half) + `wallet` (half) |
| 2 | `notifications` (third) |
| 3 | `posts` myCommunities (twoThirds, list, limit 6) |
| 4 | `newsDigest` (half) |
| 5 | `communityPulse` (half) |
| 6 | `trendingTags` (third) |
| 7 | `communitySpotlight` (third) |
| 8 | `hbd` (third) |
| 9 | `governance` (full, limit 3) |

Mobile: vitals, notifications, wallet, posts, news, tags, spotlight, hbd,
governance. Feed in list mode, no body.

### 7.4 Creator

Goal: rewards, drafts, audience and the next publish.

| Order | Widget (width) |
| --- | --- |
| 1 | `pulse` (full) or `creatorStats` (half) + `vitals` (half) |
| 2 | `draftsQueue` (third) |
| 3 | `notifications` (third) |
| 4 | `walletActions` (third) |
| 5 | `posts` my blog (twoThirds, cards, limit 4, body on) |
| 6 | `followerGrowth` (third) |
| 7 | `portfolioTrend` (half) |
| 8 | `communityPulse` (half) |
| 9 | `newsDigest` (twoThirds) |
| 10 | `trendingTags` (third) |

Drop `network`, `hbd`, `market` and `witnesses` from the first screen; they are
ambient, not creator work. Add the proposed "comments to reply" card when it
exists.

### 7.5 Witness

Goal: rank, health, round and governance in one monitor.

| Order | Widget (width) |
| --- | --- |
| 1 | `myWitness` (half) |
| 2 | `witnessHealth` (half) |
| 3 | `witnessRound` (half) |
| 4 | `governance` (half, compact) |
| 5 | `network` (third) |
| 6 | `nodeHealth` (third) |
| 7 | `block` (third) |
| 8 | `witnesses` (half) |
| 9 | `witnessVoters` (half, proposed) |
| 10 | `operations` (full, filtered) |

Remove market/HBD. The witness monitor should be dense and diagnostic.

### 7.6 Trader

Goal: price, peg, position and pending orders.

| Order | Widget (width) |
| --- | --- |
| 1 | `market` (half) |
| 2 | `hbd` (half) |
| 3 | `portfolioTrend` (half) |
| 4 | `wallet` (half) |
| 5 | `walletActions` (third) |
| 6 | `hiveEngine` (third) |
| 7 | `priceAlert` (third) |
| 8 | `internalMarket` (half, proposed) |
| 9 | `marketMovers` (half, proposed) |
| 10 | `block` (half) |
| 11 | `network` (half) |

Add "hide zero balances" and "compact" defaults; mobile shows market, hbd,
wallet, portfolio, then orders.

### 7.7 Community leader / moderator

Goal: community health, moderation, publishing and discovery.

| Order | Widget (width) |
| --- | --- |
| 1 | `communityPulse` (half) |
| 2 | `communityGrowth` (half) |
| 3 | `moderationQueue` (half, proposed) |
| 4 | `notifications` (half) |
| 5 | `posts` community feed (twoThirds, cards, limit 5) |
| 6 | `trendingTags` (third) |
| 7 | `communitySpotlight` (third) |
| 8 | `creatorStats` (third) |
| 9 | `followerGrowth` (third) |
| 10 | `governance` (half) |
| 11 | `network` (half) |

### 7.8 Governance participant

Goal: funding, proposals, votes and witness standing.

| Order | Widget (width) |
| --- | --- |
| 1 | `governance` (twoThirds, limit 6) |
| 2 | `witnessRound` (third) |
| 3 | `proposalActivity` (half, proposed) |
| 4 | `myGovernance` (half, proposed) |
| 5 | `witnesses` (half) |
| 6 | `network` (half) |
| 7 | `hbd` (third) |
| 8 | `block` (third) |
| 9 | `nodeHealth` (third) |

No market/price alerts; keep the page focused.

### 7.9 Developer / infrastructure

Goal: chain health, nodes, blocks, L2 and version adoption.

| Order | Widget (width) |
| --- | --- |
| 1 | `network` (half) |
| 2 | `nodeHealth` (half) |
| 3 | `block` (half) |
| 4 | `magiNetwork` (half) |
| 5 | `versionAdoption` (half, proposed) |
| 6 | `witnessRound` (half) |
| 7 | `hiveEngine` (half) |
| 8 | `hbd` (half) |
| 9 | `governance` (half) |
| 10 | `witnesses` (half) |
| 11 | `operations` (full, live) |

### 7.10 Vault creator / merchant

Goal: paid memberships, orders, relay/domain health and publishing.

| Order | Widget (width) |
| --- | --- |
| 1 | `vaultNextStep` (half, proposed) |
| 2 | `vaultEarnings` (half, proposed) |
| 3 | `members` (half, proposed) |
| 4 | `shopOrders` (half, proposed) |
| 5 | `relayHealth` (third, proposed) |
| 6 | `domainStatus` (third, proposed) |
| 7 | `vaultActivity` (third, proposed) |
| 8 | `posts` blog (full) |
| 9 | `communityPulse` (half) |
| 10 | `creatorStats` (half) |

### 7.11 Mobile rules for every blueprint

- First two cards must be short: pulse, notifications or market before feeds.
  If `vitals` is first, use a compact variant or move it below notifications.
- Witness limit 5; trending tags 5; posts 3–4 in `list`; no body on mobile.
- `compact` block and market.
- No masonry overlap risk: the existing <800px fallback is correct; test each
  preset at 390px and 360px.
- Prefer `rows` on mobile even when the desktop preset is masonry.
- Optional later: `hideOnMobile` per widget (e.g. Magi, node health) and a
  `mobileOrder` array; do not duplicate the layout engine.

---

## 8. Choosing a default for a user

### 8.1 Signals (cheap and approximate)

| Signal | Source | Persona hint |
| --- | --- | --- |
| Runs a witness | witness list contains the account | Witness |
| Has posts / drafts | account post count, local drafts | Creator |
| Has Hive-Engine / Magi balances or open orders | `hiveEnginePortfolio`, `market` | Trader |
| Has community roles / moderation activity | `communityRoles`, `communityModeration` | Community leader |
| Has proposal votes / high HP | `governanceHistory`, account | Governance |
| Has Vault products / shop products | `vaultDashboard`, `blogSettings` | Vault creator / merchant |
| Has node preferences/history | `nodeHistory`, settings | Developer |
| None of the above | — | Everyday reader |

These are hints, not facts. Never silently replace a layout based on them.

### 8.2 First-run flow

1. On first sign-in with no account layout and no `setupSeen` flag, show a
   sheet: **"Make this dashboard yours"**.
2. Show a recommended card ("Recommended for @name: Creator") plus the full
   gallery. Include "Keep the public dashboard" and "Start blank".
3. Selecting a card previews the draft with real data and a first-screen
   wireframe. The user presses **Use this layout** to save.
4. Store `persona` and `setupSeen` in dashboard preferences (schema bump), not
   in the public Hive profile.
5. If the user skips, keep the public layout and leave a persistent "Templates"
   link in the header or Customise. Do not show the modal again.
6. "Change template" is always available in Customise → Layouts. It loads a
   draft; it never overwrites saved named layouts.

### 8.3 Guest flow

- Use `PUBLIC_DEFAULT_LAYOUT`; no account widgets.
- Show one sign-in CTA in the header and in guest cards.
- If the guest customises, keep that layout for the browser. On first sign-in,
  offer to copy it to the account; do not silently move or delete it.
- Account-only presets are visible but marked "Sign in to use" and preview the
  public-safe variant.

---

## 9. Suggested delivery order

### Phase 0 — quick wins (1–2 days)

1. Rebalance the default first row; reduce witness limit; set default tiling to
   masonry or a balanced rows layout.
2. Split public and account defaults; remove `@ausbitbank`/`hive-139531` from
   the guest default.
3. Fix the `network` card header/refresh/updated-at; correct its `live` flag.
4. Add sign-in CTA to guest states.
5. Add the empty-layout state.
6. Make Reset a draft action (or add confirmation).
7. Fix the setup prompt copy to list all seven templates.
8. Add mobile limits and list view to the default/presets.

### Phase 1 — gallery and personalisation (3–5 days)

1. Layout gallery with previews, "Recommended", "Needs sign-in" and a
   first-screen wireframe.
2. First-run person picker and `dashboardPersonas` service (pure, tested).
3. Guest-safe preset variants.
4. Per-instance display title.
5. Standard freshness/state components.
6. Badges for notifications, pending actions, expiring votes and drafts.

### Phase 2 — P0 widgets (1–2 weeks)

1. Pulse bar (guest + signed-in).
2. Needs attention card.
3. Getting started card.
4. Tests: pure summary functions, guest/stale/empty states, axe at 390/1440,
   mobile order and no overflow.

### Phase 3 — P1 widgets and deeper layouts (2–4 weeks)

1. Security & recovery.
2. Recurring payments.
3. Moderation queue.
4. Market movers / internal market.
5. Vault earnings / next step + shop orders.
6. Node latency trend / version adoption.
7. New presets: Reader, Vault creator/merchant, Focus (pulse + one feed).

### Phase 4 — platform depth (later)

1. Opt-in layout sync (public structure only).
2. Per-breakpoint mobile order/hide.
3. Collapse/density per instance.
4. Dashboard-level refresh/pause.
5. Server-side alerts for price targets/governance if the product warrants it.

---

## 10. File map for the first PR

Phase 0 touches a small number of files and should not need a schema change:

| Concern | File |
| --- | --- |
| Public/account defaults, preset metadata, first-row balance | `src/services/dashboardLayout.js` |
| Resolve public vs account layout | `src/services/dashboardPrefs.js` |
| Empty state, greeting, draft-aware reset | `src/pages/Index.vue` |
| Guest sign-in CTA, header contract | `src/components/dashboard/DashboardWidgetState.vue`, `DashboardWidgetShell.vue` |
| Network header/refresh/freshness | `src/components/dashboard/WidgetNetworkStats.vue` |
| Setup prompt copy | `src/components/dashboard/DashboardSetupPrompt.vue` |
| Mobile limits/defaults | `src/services/dashboardLayout.js`, the affected widgets |
| Unit coverage | `tests/unit/dashboardLayout.spec.js`, `tests/unit/dashboardPrefs.spec.js` |
| Browser coverage | `e2e/dashboard.spec.js` (default types, guest, mobile, preset preview) |

Do not add a second storage schema for Phase 0. If the persona/setup flags
need persistence, extend the existing dashboard document with optional fields
and keep reading older documents unchanged.

---

## 11. Success measures and guardrails

Track:

- share of signed-in users with a customised layout;
- new-account setup completion and time to first post;
- template usage, widget add/remove rates, widget click-through;
- attention-card action rate (claim, vote, reply) without auto-signing;
- 7-day return rate and first-screen scroll depth;
- home LCP, home JS budget, number of API reads on first paint;
- axe clean at 390px and 1440px, no horizontal overflow.

Guardrails:

- No auto-broadcast, no signing from a widget, no hidden authority.
- Private data (watchlists, targets, keys) stays local or in the Vault; layout
  sync carries structure only.
- Every new card is an async chunk; expensive bodies declare `defer`; only
  genuine pollers declare `live`.
- No unbounded lists or background polling off-screen.
- Failed sources are "not checked", never "clear". Local baselines say so.
- A customised layout is never overwritten by a template or a release.
- Keep the home snapshot working for the public default.

---

## 12. Open questions

1. Is a single-row pulse bar acceptable as a default, or should the first row
   remain three cards for customisability?
2. Should layout sync be part of Vault/account metadata, or stay local with
   share strings?
3. Do we want browser notifications for price/governance alerts, or keep the
   dashboard in-page only?
4. Which public community should replace `hive-139531` as the guest default, if
   any? Community spotlight may be enough.
5. Can "needs attention" aggregate reads without duplicating network calls, or
   should it reuse the widget summaries already mounted?
