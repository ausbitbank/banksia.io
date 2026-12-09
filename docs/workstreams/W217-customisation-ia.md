# W217 — Customisation IA, scopes and blog previews

Date: 2026-12-09
Status: implemented locally; verification below

## Scope

The theme/skin surface had grown into four separate jobs with overlapping names:

- `/appearance` — the viewer's site theme and comfort settings.
- `/themes` — a mixed wall of site themes, profile skins, local palette previews
  and external demos.
- `/settings/skin` — public profile-skin authoring, plus a generated blog skin.
- `/settings/blog` — the public blog theme, layout, content, shop and membership
  settings, with no live preview.

A site theme, a profile skin and a blog look are three different targets. The
same words were used for all of them, the blog theme could be silently
overridden by custom CSS, and no page showed what the blog actually looked like
with unsaved changes.

## The model

| Target | Audience | Stored |
| --- | --- | --- |
| Site theme | This device only | Browser appearance store |
| Profile skin | Public profile and post pages | Hive profile metadata |
| Blog look | Public `name.banksia.io` blog | Hive blog metadata |
| Design pack | Portable profile + blog bundle | File / metadata |

`src/services/designModel.js` owns the shared scope labels and explains which
layer is controlling a blog:

- `auto` + no CSS → profile skin palette/type.
- `auto` + CSS → profile skin + custom/generated blog CSS.
- built-in theme + CSS → built-in theme with a visible override warning.
- no profile skin → Paper fallback.

## What changed

### Navigation and copy

- `/customise` is the single tabbed design surface, not a hub that links out.
  Its tabs are **Site appearance**, **Profile skin**, **Blog look and settings**
  and **Design library**.
- The legacy design routes redirect into the matching tab:
  `/appearance` → `/customise/appearance`, `/settings/skin` →
  `/customise/profile`, `/settings/blog` → `/customise/blog`, `/themes` →
  `/customise/library`. The tabs keep each editor alive so switching tabs does
  not discard unsaved Studio or Blog Settings changes.
- Settings index now has a **Design and customisation** group and points at the
  tabs directly.
- The quick settings panel and command palette gained **Customise**.
- `/customise/library` is presented as **Design library** with scope badges:
  `Site theme · this device`, `Profile skin · public profile`,
  `Blog look · public blog` and `Design demo · external gallery`.
- Palette adoption is renamed **Preview colours** / **Use on this device** so it
  is not mistaken for publishing a skin.
- Appearance copy now states that site themes never change a blog subdomain or
  another account’s profile.

### Blog previews

Added `src/components/theme/BlogDesignPreview.vue`, a shadow-DOM preview that:

- renders a sample blog header, hero, post cards and body;
- uses the same blog tokens, type, radius, mode, width, layout and hero options;
- applies custom/generated blog CSS inside the shadow root so it cannot leak into
  the Studio or the rest of the app;
- never executes user HTML or scripts.

It is used by:

- **Skin Studio** — a Profile/Blog toggle in the preview header; the Blog tab
  uses the generated blog stylesheet from the current draft.
- **Blog Settings** — a live preview in the Look section using unsaved form
  state.
- **Claim** — the same blog preview replaces the old static mock.
- **Design library** — a new **Blog looks** tab and preview dialog.

### Blog clarity

- Blog Settings shows whether the look comes from the profile skin, a built-in
  theme, or custom CSS.
- When custom CSS exists, the Look section and Custom CSS section show an
  override warning and a **Clear custom CSS** action.
- The claim wizard now offers **My profile skin** and defaults to `auto` instead
  of `paper`, matching `defaultBlogSettings()` and the `/blogs` copy.
- Blog Settings has clearer Look / Content / Shop / Membership / Address jump
  links and an explicit “public blog only” hint.
- Skin Studio copy now says it designs the public profile skin and can generate
  the matching blog stylesheet; the Blog tab is preview-only until the author
  applies it.

### Integration pass

The first tabbed version still let each old page keep its own header, width and
navigation. A follow-up aligned the four tabs:

- Added `CustomisePanelHeader` and used it on all four tabs, with a consistent
  eyebrow, scope pill, title, lede and action row.
- Standardised the panel width to 1180px and the same page padding.
- Blog Settings now uses the shared header, a sticky section nav
  (`Basics`, `Look`, `Branding`, `Layout`, `Sections`, `Shop`, `Content`,
  `Address`, `Membership`, `Tools`) and a wider content column.
- Moved the old “Your studio” cards into a `Blog tools` section at the bottom,
  removed the duplicate jump links and the duplicate “Open blog” button, and
  kept one “Open blog” action in the panel header.
- Removed cross-tab links that repeated the tabs themselves: Appearance’s
  “Your profile skin” and “Your blog look” sections, the Appearance/Library
  header buttons, the Studio empty-state appearance link and the design
  library’s dead-end “Use in my blog” actions.
- Added scroll margins so section-nav jumps clear the fixed app header.

### Demo looks in-app

The curated demo packs on `files.banksia.io/demos` were only links to an
external gallery. Applying one meant leaving Banksia and retyping the pack URL
in Skin Studio. The Design library now applies them directly:

- Demo cards open an in-app preview/apply dialog instead of the external
  gallery. The full gallery is still available as a secondary preview link.
- The dialog loads the validated pack with `fetchThemePack()` and offers
  profile, blog or both, depending on what the pack contains.
- The blog half is reduced to visual fields only: theme, mode, accent, layout,
  width, typography, hero, hero focus, section blocks, tag/reading-time
  toggles and the stylesheet. Demo titles, descriptions, navigation, logos,
  hero images, pinned posts, commerce, membership, domain and claim state never
  leave the demo account.
- The profile half is re-attributed to the signed-in account and records the
  demo author in `remixedFrom`, matching the Skin Studio remix convention.
- Applying refreshes the account, merges into the current posting metadata and
  queues one `account_update2` posting-authority operation, then opens the
  signing queue.
- Signed-out visitors see the full preview and a sign-in action instead of a
  dead end.

## Affected routes and components

- `/customise/appearance`, `/customise/profile`, `/customise/blog`,
  `/customise/library` (new canonical routes), plus redirects from
  `/appearance`, `/themes`, `/settings/skin`, `/settings/blog`.
- `/claim`, `/blogs`, `/settings`.
- `src/pages/customise.vue`, `appearance.vue`, `themeWall.vue`, `skinStudio.vue`,
  `blogSettings.vue`, `claim.vue`, `blogs.vue`, `settingsIndex.vue`.
- `src/components/theme/BlogDesignPreview.vue`,
  `src/components/theme/DemoLookDialog.vue`.
- `src/services/designModel.js`, `claimWizard.js`, `themeDemoApply.js`.
- `src/components/settings.vue`, `src/components/CommandPalette.vue`.
- `src/router/routes.js`.

## Authority and privacy

- Applying a demo queues the existing `banksia.io` profile/blog metadata write
  with the posting key. It is one operation, and nothing is published until the
  author signs it in the queue.
- Only the pack's visual fields are merged. Demo blog identity and commerce
  settings are dropped before the operation is built.
- Blog previews are client-side only. Applying a demo fetches the public demo
  pack, then composes the operation locally.
- Custom CSS remains sanitised before preview and storage; the preview uses a
  shadow root as an additional isolation boundary.
- Site-theme and palette choices remain local to the browser.

## Verification

- `bun run test` — full unit suite.
- `bun run lint` — ESLint, theme tokens, ARIA labels, security sinks and docs.
- `bun run build` — production build.
- `e2e/customise.spec.js` — tab navigation, blog-settings preview, claim default,
  design-library blog preview and the demo apply flow (including axe and a
  queued operation that keeps the account's blog identity).
- `e2e/theme-share.spec.js` — Studio Profile/Blog preview, remix and local
  palette preview.
- `e2e/themes.spec.js` — existing site-theme and profile-skin behaviour.

## Deferred

- Adding `target` to the strict theme schema. Built-in site themes are used as
  Studio presets and pass through `validateTheme`; a new manifest field needs a
  schema migration. The scope model lives in `designModel.js` instead.
- Splitting Blog Settings into separate routes for Look and Content/commerce.
  The section anchors and preview make the current page navigable without
  changing the metadata write path.
