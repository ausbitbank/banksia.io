# W232 — Guard discoverability, loading previews and spoiler rendering

Date: 2026-12-31
Status: implemented on `master` with unit coverage; no live deployment smoke is
recorded in this record. This record groups the smaller shipped UI slices that
had no workstream record.

## Scope

Three reader/security polish slices:

1. **Guard discoverability and signing safety** — make Banksia Guard findable
   and fail closed on ambiguous signing inputs.
2. **Route loading previews and progressive surfaces** — page-matched loading
   and error previews while lazy routes and data load.
3. **PeakD spoiler rendering** — render author `<details>` and PeakD-style
   spoiler blockquotes as collapsible spoilers.

No signing authority, moderation policy or Vault cryptography changes.

## Shipped

### Guard discoverability and signing safety

- Banksia Guard entries in `src/components/CommandPalette.vue`,
  `src/components/SettingsPanel.vue` and `src/pages/settingsIndex.vue`, with
  labels in all 16 locale catalogs.
- `src/pages/guard.vue` surfaces guard-off, panic-lock and storage-failure
  states, confirms panic-lock activation and offers a signed-in action when
  signed out.
- `src/services/security/signingGuard.js` and
  `src/services/security/signingGate.js` fail closed on unreadable amounts,
  negative caps and unknown operations, multiply recurrent transfers by
  execution count, preserve recent counted audit entries, record passkey
  approvals distinctly and gate Send All explicitly.
- `src/components/Queue.vue` re-resolves queued actions after async guard
  prompts; direct community signing is evaluated against the actual signing
  account.

### Route loading previews and progressive surfaces

- `src/components/ui/RouteLoadingPreview.vue`, `RouteProgress.vue` and
  `src/utils/routeGate.js` provide page-matched loading/error previews used by
  the lazy route gates (`composeGate.vue`, `marketGate.vue`, `searchGate.vue`,
  `walletGate.vue`), with `WalletLoadingSkeleton.vue` for the wallet.
- Removed the artificial `/market` gate delay, loaded market data
  progressively with coalesced polling, and added loading/error states across
  wallet, browse/front feeds, communities, blocks, witnesses, blog vault, HBD
  and account surfaces.
- `src/components/CommunityHeader.vue` now has explicit subscriber/activity
  error states and a community error state with a retry action instead of
  collapsing to an empty tab.
- Performance budgets in `docs/performance/budgets.json` were updated for the
  new loading assets.

### PeakD spoiler rendering

- `src/utils/postDetails.js` preserves author `<details>/<summary>` blocks
  that render-helper would flatten, renders their contents through the same
  markdown pipeline (nested up to depth 4), and converts PeakD-style
  blockquotes (`>! [Summary] body` and `> ! [Summary] body`) into collapsed
  `<details>` spoilers while leaving fenced and inline code literal.
- `src/components/render.vue` and `src/css/app.scss` style the collapsible
  spoiler cards.

## Authority and privacy

No signing authority or key handling is added; Guard changes are fail-closed
gating of existing sign paths. Loading previews are local UI state, and spoiler
rendering stays inside the existing sanitized post HTML pipeline.

## Verification

- Guard: extended `tests/unit/signing-guard.spec.js` and
  `tests/unit/signing-gate.spec.js`.
- Loading previews: added/updated `tests/unit/route-gates.spec.js`,
  `blocks-page.spec.js`, `browse-loading.spec.js`, `communities-page.spec.js`,
  `community-members.spec.js`, `front-loading.spec.js`, `hbd-page.spec.js`,
  `internal-market.spec.js`, `merged-feed-component.spec.js`,
  `post-preview.spec.js` and `prices.spec.js`.
- Spoilers: `tests/unit/post-details.spec.js` covers `<details>` and PeakD
  blockquote spoilers through the post HTML pipeline.
- No live production deploy smoke is recorded in this record.

## Remaining work

- URL state for orders tabs and wallet activity filters (`W178`).
- Real hardware authenticator and physical QR device smoke tests (`W224`).
