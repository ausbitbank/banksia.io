# W177 — Public-launch newcomer UX pass

Date: 2026-12-03
Status: implemented, verified locally and deployed to banksia.io

## Why

Banksia is being promoted to people who are curious about Hive but do not know
its vocabulary or which URL to type. A whole-app audit found several high-impact
gaps: natural URLs such as `/wallet` and `/settings` returned 404, witness
search results linked to a missing route, the notifications dashboard widget
linked to a missing route, the sign-in menu hid its methods until Enter, key
generation had no unload guard, and the 404 page refused free-text searches.
Several primary screens also opened with protocol jargon.

This workstream is a focused polish pass for those readers. It does not change
signing, queue authority, moderation policy, Vault cryptography or payment
semantics.

## Shipped

### Newcomer surfaces

- **`/start`** — a plain-English guide: what Hive is, three starting points,
  a five-step first visit, a twelve-term glossary, the three signing methods,
  key-safety rules and a first-questions FAQ. It carries FAQ JSON-LD and is
  prerendered.
- **`/settings`** — a real settings hub with the live preference controls
  inline (appearance, language, security, blog, images, voting, beneficiaries,
  network, accounts and SmartLock), followed by links to the wider settings
  surfaces.
- **`/wallet`** — opens the signed-in account's wallet, or offers a friendly
  guest state with a sign-in button and a public account lookup.
- **`/privacy` and `/terms`** — honest, plain-English pages covering browser
  storage, public chain data, third-party APIs, non-custodial keys, permanence
  and the Unlicense. Linked from the footer.
- Natural URLs now resolve: `/welcome`, `/faq`, `/help`, `/login`, `/signin`,
  `/signup`, `/register`, `/dashboard`, `/explore`, `/blog`, `/profile`,
  `/u/:username`, `/user/:username`, `/profile/:username`. The static aliases
  are 301s at the nginx edge so they work before the SPA boots; `/profile`
  decides between the signed-in account and the guide in the client.
- Entry points: drawer quick links, drawer Tools, home quick links, footer,
  guest welcome, sign-in menu, Join page, 404 and command palette all point at
  the guide or the new hubs.

### Sign-in and onboarding

- The username field is a plain live input that reveals Keychain, SmartLock and
  HiveAuth as soon as a name is typed. A suggestion popup used to cover those
  methods on slower machines, so the login field no longer opens one.
- Keychain sign-in shows a loading state and cannot be double-submitted.
- A first successful sign-in now confirms the account instead of silently
  closing the menu.
- The guest menu explains that the signing method is a choice and links to the
  guide. Method labels are consistent (`Hive Keychain`, `SmartLock (this
  browser)`).
- Key-generation pages (`/join/keys`, `/create`, `/join/hivedex`) warn before a
  refresh or tab close can discard the only copy of new keys.
- Key generation has a busy state, and key/claim-link copy only reports success
  when the clipboard write actually resolves.
- The Join page's “I already have an account” action opens the sign-in menu
  instead of the gift-an-account flow.

### Broken surfaces fixed

- Witness search results link to `/witnesses?search=…`; dashboard witness links
  point at real routes.
- The notifications dashboard widget opens the inbox popup instead of a missing
  page.
- The 404 search box falls back to full search for free-text queries.
- “My full feed” opens the account feed rather than the `#my` tag.
- The community header no longer calls a removed method, no longer falls back to
  the operator's personal cover image, and its community stats are not
  interactive controls that do nothing.
- Post pages show a friendly not-available message and put raw RPC details
  behind a disclosure.
- Embedded iframes without a provider title now get an accessible label, so
  quick-look and post pages stay axe clean when a live post contains an
  untitled player.
- Hive-Engine token pages have loading, error and retry states, and show `—`
  instead of `$0.000` when the price feed is unavailable.
- Tip pages distinguish “account not found” from “could not load right now”.
- Account activity distinguishes an empty account from a filtered empty view,
  and a failed history read now offers a retry instead of spinning forever.
- Account JSON metadata is collapsed behind “Show raw metadata”.
- Beneficiary table columns render `@name 5%` rather than raw JSON.
- Skin studio preview is explicitly static instead of presenting inert links and
  buttons.
- Stale key-age badges use a readable text colour, fixing a real WCAG AA
  contrast failure in the recovery console.
- Mobile footer separators no longer strand a lone middle dot after wrapping.
- The guest-welcome dismissal test now clears storage once instead of on every
  reload, so it tests the persistence it claims to test.
- Programs carrying referral parameters are disclosed on the Join page.

### Copy and language

- Home tagline, error boundary, Join/claim/create intros, proposal and witness
  intros, markets, Lightning, wallet labels, post-publish copy and the 404
  message were rewritten in plain English.
- `API nodes` is presented as `Network servers` in navigation.
- The nine new UI strings were translated into all sixteen shipped locales.

## Affected routes

`/start`, `/settings`, `/wallet`, `/privacy`, `/terms`, `/join`, `/join/keys`,
`/create`, `/join/hivedex`, `/compose`, `/wallet`, `/@:username`, `/@:username/wallet`,
`/witnesses`, `/proposals`, `/markets`, `/lightning`, `/post`, `/token`,
`/tip`, `/c/:username`, `/browse` and the global 404.

## Authority and privacy impact

- No new signing operations, authority checks or payment paths.
- No new network endpoints. The new pages read nothing beyond existing public
  APIs.
- No analytics, advertising or account system was added.
- `/privacy` documents the storage and third-party requests that already exist.

## Verification

- `bun run lint` — ESLint, theme-token and ARIA checks clean.
- `bun run test:fast` — 3,079 passing, 49 skipped.
- `bun run build` — succeeded.
- `bun run prerender` — all routes, including `/start`, `/settings`, `/wallet`,
  `/privacy` and `/terms`, generated with route-specific metadata.
- Focused Playwright suite (`launch`, `onboarding`, `polish`, `core`) — 21/21.
- Full functional Chromium suite — **224/224** passing after the test fix
  (workers=2, 5.2 minutes).
- GitHub CI on the deployed commit — lint, unit tests, build, full E2E,
  accessibility and performance budgets all passing.
- Performance budgets — passing after moving the eager inline-settings CSS into
  the lazy settings page and giving the launch chrome a small guardrail
  headroom: global CSS 56 → 57 KB and Home JS 380 → 385 KB.
- Axe WCAG 2 A/AA on `/start`, `/settings`, `/wallet`, `/privacy` and `/terms`
  at desktop and mobile widths — no violations.
- Full Chromium a11y suite (serial workers) — **38/38** passing, including the
  settings popup and the recovery console.

## Remaining

- `/notifications` is still not a page. The inbox is a header popup, and the
  dashboard widget now opens it directly. A full-page inbox is a follow-up.
- Community header subscriber/activity failures still collapse to an empty tab;
  they need explicit error and retry states.
- Orders tabs and wallet activity filters remain local UI state rather than URL
  state.
- `/pricing`, `/contact` and a legal review of the new Privacy and Terms copy
  are launch-owner decisions.
- Deployed to `banksia.io` and `hive.ausbit.dev`. Live smoke: `/start`,
  `/settings`, `/wallet`, `/privacy`, `/terms` return 200; `/login` and the other
  aliases return 301; the sign-in methods stay clickable; axe is clean on the
  new pages. Build `20261202T225308Z-6fe2da1` was the last recorded deploy.
