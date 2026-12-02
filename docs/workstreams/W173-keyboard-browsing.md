# W173 — Keyboard browsing pass

Date: 2026-12-02
Status: implemented, verified and deployed

## Scope

The app already had a command palette (`Ctrl/⌘ K` or `/`), `g` chords, `?` help,
a skip link and `:focus-visible` rings. This pass closes the gaps that made
keyboard-only browsing feel incomplete:

1. **Focus now follows client-side navigation.** A new `routeFocus` boot listens
   to `router.afterEach`. When the navigation came from the keyboard, focus
   moves to the new page region (`[data-route-focus]`), so Tab continues inside
   the page instead of restarting from the document. Page-owned focus (the
   search field, composer title) and open dialogs are preserved; query-only
   changes (quick look) and in-page hashes are ignored.
2. **Screen readers hear the new page.** `App.vue` exposes a polite
   `#route-announcer` live region; the boot writes the new `h1` (or document
   title) after the route renders.
3. **Feeds gained `j` / `k` navigation.** Post cards expose one `data-post-nav`
   stop even when a card has several opening controls. `j` and `k` move to the
   next/previous card and scroll it into view; Enter opens it. Global shortcuts
   ignore keys while a dialog is open, so feed focus never moves behind a modal.
4. **The `g` map covers the main surfaces.** Added Explore, Trending,
   Communities, Accounts, Account recovery and Join Hive. The full map lives in
   `src/config/keyboard.js`, shared by the handler and the help dialog.
5. **Shortcuts are easier to discover.** The drawer has a **Keyboard shortcuts**
   entry, pressing `g` shows a short visual key map, and the header keycap uses
   the platform modifier (`⌘K` on Apple hardware, `Ctrl K` elsewhere).
6. **One main landmark.** The page container no longer duplicates the `main`
   role that Quasar's `q-page` already renders.

## Components

| Area | Files |
| --- | --- |
| Shortcut map, typing guard, feed focus helper | `src/config/keyboard.js` |
| Route focus and live announcement | `src/boot/routeFocus.js`, `src/App.vue`, `quasar.config.js` |
| Shortcut dialog and `g` hint | `src/components/ui/KeyboardShortcuts.vue` |
| Platform-aware keycap and drawer entry | `src/layouts/MainLayout.vue`, `src/components/CommandPalette.vue` |
| Focus target on blog hosts | `src/layouts/BlogLayout.vue` |
| Feed stops | `src/components/postPreview.vue`, `src/components/HomePostRow.vue`, `src/components/blog/BlogPostCard.vue`, `src/components/browseTable.vue`, `src/components/shortForm/ShortFormCard.vue` |
| Tests | `tests/unit/keyboard-navigation.spec.js`, `e2e/keyboard.spec.js` |

## Routes

No route, API, storage key or signing path changed. The new behaviour applies to
the main app shell and the blog layout.

## Authority and privacy

- No authority, signing, queue, payment or chain read changed.
- The shortcut map is static client configuration.
- The route announcer contains only the visible page heading.

## Verification

- `bun run lint` — clean (theme tokens and ARIA checks pass).
- `bun run test:unit` — **329 files / 3,091 tests** passing, including the
  slow-tagged coverage.
- `bun run build` — succeeded.
- Targeted Playwright `e2e/keyboard.spec.js` — 5/5 passing: skip link, command
  palette focus restore, `?` help, `g` chords and `j`/`k` feed movement.
- Regression Playwright `e2e/core.spec.js`, `e2e/browse.spec.js` and
  `e2e/search.spec.js` — 24/24 passing.
- Axe checks re-run at 1440×900 and 390×844 for `/`, `/blocks` and
  `/communities` — zero violations.
- Deployed on 2026-12-02 at `20261202T125619Z-4cd457127f5f`. The live smoke
  confirmed that `g` shows the key map and `?` opens the shortcut dialog.

## Remaining

- `j`/`k` only marks the main post cards. Other custom lists (witness rows,
  proposal rows, table-only views) still use Tab.
- A full axe matrix for every theme/variant remains open in the W85/W86
  follow-ups.
- The `g` hint is visual only; the accessible list stays in the `?` dialog.
