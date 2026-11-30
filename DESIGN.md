---
name: Banksia
description: Fast, local-first Hive explorer, wallet and creator toolkit — "Rooted in Hive."
colors:
  slate-void: "#080d11"
  slate-night: "#0d1114"
  slate-hollow: "#151c21"
  slate-card: "#141a1e"
  slate-lift: "#1a2329"
  slate-sink: "#10181d"
  text-bone: "#e4eaed"
  text-white: "#ffffff"
  text-ash: "#cfd8dc"
  text-slate: "#b0bec5"
  text-smoke: "#90a4ae"
  text-dim: "#78909c"
  ink-inverse: "#0b1d2a"
  primary-steel: "#3e92cc"
  link-water: "#4fc3f7"
  link-water-light: "#81d4fa"
  link-violet: "#ce93d8"
  banksia-red: "#e31337"
  accent-orchid: "#9c27b0"
  positive-moss: "#81c784"
  negative-clay: "#e57373"
  warning-amber: "#ffb74d"
  info-sky: "#81d4fa"
  border-slate: "#2a3942"
  border-hairline: "rgba(255, 255, 255, 0.09)"
  border-strong: "rgba(255, 255, 255, 0.18)"
  focus-signal: "#ffd54f"
  code-well: "#1a272d"
typography:
  display:
    fontFamily: "Roboto, Helvetica Neue, Helvetica, Arial, sans-serif"
    fontSize: "clamp(1.4rem, 2.6vw, 1.9rem)"
    fontWeight: 600
    lineHeight: 1.3
    letterSpacing: "-0.01em"
  headline:
    fontFamily: "Roboto, Helvetica Neue, Helvetica, Arial, sans-serif"
    fontSize: "clamp(1.55rem, 3vw, 2.05rem)"
    fontWeight: 600
    lineHeight: 1.15
    letterSpacing: "-0.02em"
  title:
    fontFamily: "Roboto, Helvetica Neue, Helvetica, Arial, sans-serif"
    fontSize: "1.5rem"
    fontWeight: 600
    lineHeight: 1.3
  body:
    fontFamily: "Roboto, Helvetica Neue, Helvetica, Arial, sans-serif"
    fontSize: "1rem"
    fontWeight: 400
    lineHeight: 1.65
  label:
    fontFamily: "Roboto, Helvetica Neue, Helvetica, Arial, sans-serif"
    fontSize: "0.75rem"
    fontWeight: 700
    lineHeight: 1.3
    letterSpacing: "0.07em"
  code:
    fontFamily: "ui-monospace, SFMono-Regular, Menlo, Consolas, 'Liberation Mono', monospace"
    fontSize: "0.9em"
    fontWeight: 400
    lineHeight: 1.5
rounded:
  button: "3px"
  input: "4px"
  sm: "6px"
  md: "8px"
  card: "10px"
  lg: "12px"
  chip: "16px"
  pill: "999px"
spacing:
  "1": "4px"
  "2": "8px"
  "3": "12px"
  "4": "16px"
  "5": "24px"
  "6": "32px"
components:
  button-primary:
    backgroundColor: "{colors.primary-steel}"
    textColor: "{colors.ink-inverse}"
    rounded: "{rounded.button}"
    height: "32px"
    padding: "0 16px"
    typography: "{typography.label}"
  button-primary-hover:
    backgroundColor: "{colors.link-water}"
    textColor: "{colors.ink-inverse}"
    rounded: "{rounded.button}"
    height: "32px"
    padding: "0 16px"
  button-ghost:
    backgroundColor: "transparent"
    textColor: "{colors.text-slate}"
    rounded: "{rounded.button}"
    height: "32px"
    padding: "0 12px"
  card:
    backgroundColor: "{colors.slate-card}"
    textColor: "{colors.text-bone}"
    rounded: "{rounded.card}"
    padding: "12px 16px"
  card-stat:
    backgroundColor: "{colors.slate-lift}"
    textColor: "{colors.text-bone}"
    rounded: "{rounded.card}"
    padding: "14px 15px"
  input-outlined:
    backgroundColor: "{colors.slate-sink}"
    textColor: "{colors.text-bone}"
    rounded: "{rounded.input}"
    height: "40px"
    padding: "0 12px"
  chip:
    backgroundColor: "rgba(228, 234, 237, 0.03)"
    textColor: "{colors.text-slate}"
    rounded: "{rounded.pill}"
    height: "24px"
    padding: "0 8px"
  nav-header:
    backgroundColor: "rgba(13, 17, 20, 0.94)"
    textColor: "{colors.text-bone}"
    height: "48px"
    padding: "0 16px"
---

# Design System: Banksia

## Overview

**Creative North Star: "The Midnight Field Guide"**

Banksia is a naturalist's reference to a living chain, read at night. The ground is cold slate, the type is compact and confident, and the only saturated colour is the one that carries meaning: cyan for a path you can follow, steel blue for an action you can take, red for the chain state that needs care. Nothing glows for decoration. The interface is dense because the subject is dense — blocks, operations, delegations, markets, votes — and density is a form of respect for the reader.

The system is an instrument, not a poster. Cards are flat panels on a dark ground, separated by hairlines rather than shadows; the only things that float are menus, dialogs and toasts, and they lift by a single step. Typography does the hierarchy work: weight and a tight negative track at the top, small tracked uppercase eyebrows to label sections, tabular numerals everywhere a quantity appears. Spacing follows a 4px rhythm that steps up sharply at 24px and 32px, so a page reads as a few clear bands rather than a uniform grid.

The identity is Hive-native but understated. The Hive red of the brand appears as the secondary/critical colour, not as the primary action colour; the primary action is the calmer steel blue. This keeps financial surfaces from feeling like alerts. Long-form creator content inherits the same chassis — a post renders inside the same flat card language as a block detail — so the explorer and the publishing side read as one product, not two.

**Key Characteristics:**
- Dark slate ground, flat cards, hairline borders, shadow reserved for overlays.
- One accent per meaning: cyan = link/navigation, steel blue = primary action, red = critical, amber = focus.
- Compact 4px spacing rhythm; 32px minimum control height; dense but never cramped.
- Roboto throughout, with tabular numerals on all amounts and a mono stack for keys, hashes and code.
- Sentence-case labels; uppercase only for small tracked eyebrows.
- Theme-able by design: every colour is a `--c-*` custom property, so Hive Light and the skin themes re-skin the same contract without changing structure.

## Colors

A cold, low-chroma slate world where saturation is a signal, not an atmosphere.

### Primary
- **Steel Blue** (#3e92cc): The action colour. Filled primary buttons, active tabs, selected states. Carries dark ink (`#0b1d2a`) on top, never white — white on steel blue is only ~3.4:1.
- **Water Cyan** (#4fc3f7): Links, navigation affordances, and the hover lift for primary actions. This is the colour the eye follows through a page.
- **Skylight Cyan** (#81d4fa): Link hover and visited-adjacent states; also the `info` semantic.

### Secondary
- **Banksia Red** (#e31337): The brand signature, used as the critical/secondary colour — destructive actions, negative deltas, live-failure states. It is deliberately *not* the default primary button.

### Tertiary
- **Orchid** (#9c27b0): Accent for community, badges and creator-side identity; paired with soft `#e1bee7` for low-emphasis accents.
- **Visited Violet** (#ce93d8): Visited links only.

### Neutral
- **Slate Void** (#080d11): The deepest ground — page backdrop behind glass headers, scrims, and footer wash.
- **Slate Night** (#0d1114): The app background and the drawer fill.
- **Slate Hollow** (#151c21): Dialog and table surfaces.
- **Slate Card** (#141a1e): Default card fill.
- **Slate Lift** (#1a2329): Raised/inner panel, code chrome, the faint `3% text` wash used for stat cards.
- **Slate Sink** (#10181d): Recessed surfaces — menus, table headers, filled inputs.
- **Bone** (#e4eaed): Body text. **White** (#ffffff): headings and strong emphasis only.
- **Ash → Dim** (#cfd8dc → #78909c): A five-step muted ramp for secondary text, captions and eyebrows. Use the lightest that still reads; do not invent intermediate greys.
- **Border Slate** (#2a3942) with **Hairline** (`rgba(255,255,255,.09)`): structural borders are the hairline; `border-slate` is for dividers that must survive a screenshot.
- **Field Boundary** (`color-mix(in srgb, var(--c-text) 45%, transparent)`): the only border allowed above the hairline. Inputs carry it because a control boundary has a 3:1 minimum (WCAG 1.4.11) that the hairline is nowhere near. It derives from the theme's text colour, so it holds in every theme; Hive Light overrides it to 55% and high-contrast pins it to the text colour.
- **Focus Signal** (#ffd54f): Reserved exclusively for focus.

### Named Rules
**The One Signal Rule.** Saturation is meaning. If a colour is on screen, it is telling the reader where they can go (cyan), what they can do (steel), or what is wrong (red). Never add colour for emphasis, decoration, or "visual interest."

**The Ink Rule.** Anything filled with steel blue or cyan carries dark ink (`#0b1d2a`), not white. White text on the light end of this palette fails contrast.

**The Amber Reservation Rule.** `#ffd54f` means keyboard focus and nothing else — never a warning badge, never a highlight, never a chart series. Warnings use `warning-amber` (#ffb74d).

## Typography

**Display Font:** Roboto (with Helvetica Neue, Helvetica, Arial, sans-serif)
**Body Font:** Roboto (self-hosted Latin + Latin Extended woff2, `font-display: optional`)
**Label/Mono Font:** `ui-monospace, SFMono-Regular, Menlo, Consolas, "Liberation Mono", monospace`
**Icon Font:** Material Icons (subset at `src/assets/material-icons-subset.woff2`, declared in `material-icons.scss` and fingerprint-built by Vite). Icons are decorative by default and carry `aria-hidden`; the accessible name lives on the control.

**Character:** One family, tightly tuned. Roboto carries every role, and hierarchy comes from size, weight and tracking rather than a second typeface. The result reads as a tool, not a magazine — the mono stack is the only visible seam, and it appears exactly where machine data begins.

### Hierarchy
- **Headline** (600, `clamp(1.55rem, 3vw, 2.05rem)`, 1.15): Page and market/network section titles. Negative tracking (−0.02em) keeps long titles from sprawling.
- **Display** (600, `clamp(1.4rem, 2.6vw, 1.9rem)`, 1.3): Standard page titles where the content is a list or feed rather than a feature.
- **Title** (600, 1.5rem, 1.3): Panel headings, dialog titles, card titles. Panel titles drop to ~1.02rem when nested inside a dashboard card.
- **Body** (400, 1rem, 1.65): Prose, descriptions and post bodies. Long-form text caps at 68ch (`.page-intro`) or 720px (`.market-intro`).
- **Label** (700, ~0.68rem, 0.07em, uppercase): Eyebrows, stat-card headers, shelf labels. The only sanctioned uppercase.
- **Mono** (400, 0.9em, 1.5): Keys, hashes, signatures, JSON, and inline code. Code blocks sit in `code-well` (#1a272d) with a `code-border` hairline and 3px radius.

### Scale

Every text size resolves to one of nine steps. Component styles reference the token, never a literal rem value.

| Token | Size | Role |
|---|---|---|
| `--fs-2xs` | 0.75rem / 12px | Floor for functional text: eyebrows, stat labels, badges, keycaps |
| `--fs-xs` | 0.8125rem / 13px | Dense secondary labels |
| `--fs-sm` | 0.875rem / 14px | Table cells, list rows, metadata |
| `--fs-base` | 1rem / 16px | Body copy, metric values |
| `--fs-md` | 1.125rem / 18px | Section headings inside cards |
| `--fs-lg` | 1.3rem / 20.8px | Panel titles, card headings |
| `--fs-xl` | 1.5rem / 24px | Dialog and page titles |
| `--fs-2xl` | 1.75rem / 28px | Editorial headings |
| `--fs-3xl` | 2rem / 32px | Blog and feature headings |
| `--fs-display` | `clamp(1.4rem, 2.6vw, 1.9rem)` | List/feed page titles |
| `--fs-headline` | `clamp(1.55rem, 3vw, 2.05rem)` | Market and network page titles |

### Named Rules
**The Sentence Case Rule.** Buttons and tabs are sentence case. Quasar's default uppercase is overridden globally — do not reintroduce `text-transform: uppercase` on controls.

**The Tabular Rule.** Every quantity — balances, prices, vote counts, block numbers, percentages — sets `font-variant-numeric: tabular-nums`. Columns must align or the table is unreadable.

**The One Step Rule.** Body copy is never smaller than 0.8rem, and metadata never smaller than 0.66rem. When a label needs to shrink further, cut the words instead.

## Layout

The spatial model is a centred shell with a hard `1280px` ceiling (`max-width: 1280px; margin: 0 auto`) and a 4px spacing rhythm. Vertical bands are generous — `24px` between sections, `32px` at the page foot — while elements inside a card stay tight at `8–16px`. The contrast between the two is what makes a dense page scan as organised.

Cards use internal padding of `0.85rem 1rem` for headers, `0.35rem 1rem` for body and `0.55rem 1rem` for footers, separated by hairlines rather than gaps. Stat grids are `repeat(auto-fit, minmax(min(100%, 205px), 1fr))` with `12px` gaps — they reflow to one column on phones without a media query.

The home dashboard is a 12-column widget grid that users can retile in Customise. Rows is the default because it renders without measurement; masonry is available for viewers who would rather close the gaps under short panels.

Breakpoints follow Quasar: **sm 600px**, **md 1024px**, **lg 1440px**, **xl 1920px**. The only behaviour switch that matters below `600px` is compression, not restacking: shells drop to `12px`/`8px` padding, titles floor at 1.5rem, secondary affordances (sort icons, panel link buttons, section hints) hide, and horizontal scroll is confined to the element that needs it (`.q-tabs`, tables) rather than the page.

## Elevation & Depth

**The Flat-By-Default Rule.** At rest, surfaces are flat. A card is a fill plus a 1px hairline; there is no ambient shadow on content. Depth is expressed by one of two moves: a tonal step (card `#141a1e` → sink `#10181d` → lift `#1a2329`) or a single elevation event for something that genuinely overlays the page.

Shadow carries exactly three roles, all overlay-only, and always derives from `--c-shadow` so a re-skin can retint it.

### Shadow Vocabulary
- **`--shadow-sm`** (`0 1px 2px color-mix(--c-shadow 28%)`): the smallest lift — sticky sub-headers, raised chips.
- **`--shadow-card`** (`0 6px 18px color-mix(--c-shadow 26%)`): menus that read as detached sheets, skin-scoped cards that opt into lift.
- **`--shadow-pop`** (`0 14px 40px color-mix(--c-shadow 45%)`): dialogs, popup proxies, command palette. The only strong shadow in the system.

Glass is a material, not a default: the header (`rgba(13,17,20,.94)`) and the scrim (`rgba(4,8,12,.72)`) are the two sanctioned translucent surfaces. `backdrop-filter` appears only when a skin explicitly opts into a glass card.

## Shapes

Corners are softly technical and deliberately inconsistent by role, which keeps the hierarchy legible at small sizes:

- **Controls: 3px** (Quasar button rectangle) — crisp enough to read as an instrument, not a lozenge.
- **Fields: 4px** — slightly softer than buttons so inputs don't look clickable.
- **Small surfaces: 6px** (`--radius-sm`) — images inside posts, inline code, code blocks.
- **Media: 8px** (`--radius-md`) — vault locks, product tiles, inline media frames.
- **Cards: 10px** (`--radius-card`) — the single most recognisable radius in the product; every card, table container, dialog, menu and carousel uses it.
- **Hero surfaces: 12px** (`--radius-lg`) — blog covers, community cards, cart panels. One step above a card, never used for a nested element.
- **Pills: 999px** (`--radius-pill`) — sort switchers, status chips, link buttons, filter toggles.
- **Quasar chips: 16px** — kept at the framework default so dense tag rows stay compact rather than capsule-shaped.

Borders are hairlines by default (`1px` at 9% white). A solid `#2a3942` border is reserved for fields, tables and anything that must remain visible against a mid-tone image. There is no border-plus-shadow combination on a resting surface.

## Components

**Character: dense and precise.** Controls are compact, labels are sentence case, and state is communicated by a fill change or a hairline shift rather than by motion or shadow.

### Buttons
- **Shape:** 3px radius, `min-height: 32px`, `letter-spacing: 0.01em`, sentence case.
- **Primary:** steel blue fill (`#3e92cc`) with dark ink (`#0b1d2a`). Inside dialogs the fill darkens to `color-mix(primary 42%, slate-void)` with white text so the action survives the scrim.
- **Hover / Focus:** hover shifts the fill toward cyan; focus is a 3px amber (`#ffd54f`) outline at 2px offset. No transform or scale on buttons — the only scale-on-hover in the product is the `.hvr` icon utility, at 1.2 with a 1° rotation.
- **Ghost / Flat:** transparent fill, `text-slate` label, hover raises the label to `text-white` and adds a 7% white wash. Toolbar icons are flat + round + `dense`.

### Chips
- **Style:** pill (`999px`) or framework 16px; 1px hairline border; background is a 3% text wash rather than a solid fill; label `text-slate` at 0.72rem.
- **State:** status variants recolour border and text only — `--ok` moss, `--warning` amber, `--critical` clay. Selected filter chips use a 16% cyan wash with a 35% cyan inset ring, never a filled cyan block.

### Cards / Containers
- **Corner Style:** 10px everywhere.
- **Background:** `slate-card` (#141a1e) for content cards; `slate-lift` or a 3% text wash for stat/utility cards; `slate-sink` for recessed panels.
- **Shadow Strategy:** none at rest (see Elevation).
- **Border:** 1px hairline; footers and headers separated by hairlines, not gaps.
- **Internal Padding:** header `0.85rem 1rem 0.7rem`, body `0.35rem 1rem 0.55rem`, footer `0.55rem 1rem 0.65rem`.

### Inputs / Fields
- **Style:** outlined fields use the field boundary token (`--c-field-border`, ≥3:1); filled fields use `slate-sink` with the same boundary on their bottom rule. Text is `text-bone`, labels and helper text are `text-subtle`. Quasar's floating label is kept.
- **Focus:** the field's own colour shift plus the global amber ring; no glow.
- **Error / Disabled:** error text uses `negative-clay`; disabled controls drop to `text-faint` with no opacity trickery on the container.

### Navigation
- **Header:** translucent `slate-void` at 94%, 48px tall, hairline bottom border. Brand mark 14×24 with the wordmark hidden below `sm`. Actions are flat, dense, round icon buttons; the search affordance is a wider flat button with a `Ctrl K` keycap.
- **Drawer:** 300px, solid `slate-night`, overlay mode, no radius; nav items are `q-item` rows with `text-soft` labels that raise to `text-white` on hover.
- **Tabs:** labels `text-soft`, active `text-white`; the strip scrolls internally (`overflow: hidden` + `min-width: 0`) and never pushes page width. Tab and button labels are never underlined on hover.
- **Footer:** centred, `text-muted` at 0.8rem, hairline top border, 50% void wash.

### Tables
- **Style:** `slate-hollow` container with 10px radius; header row `slate-sink`; rows separated by hairlines.
- **State:** row hover is a 4% white overlay — never a colour fill.
- **Behaviour:** amounts and counts are tabular; long values wrap inside the cell (`overflow-wrap: break-word`) instead of widening the table.

## Do's and Don'ts

### Do:
- **Do** reference `--c-*` custom properties for every colour. Structure and geometry are app-owned; only the token values change per theme.
- **Do** put dark ink (`#0b1d2a`) on steel-blue and cyan fills.
- **Do** use the 4px spacing scale (`--space-1` … `--space-6`) and step up at 24/32px for band separation.
- **Do** keep cards flat with a 1px hairline and reach for a tonal surface step before reaching for a shadow.
- **Do** set `font-variant-numeric: tabular-nums` on any number a reader might compare.
- **Do** use 0.68rem / 0.07em tracked uppercase for eyebrows, and sentence case for every control label.
- **Do** reference `--fs-*` for type size and `--radius-*` for corners. A literal `font-size` or `border-radius` in a component is drift.
- **Do** keep the focus ring visible: 3px `#ffd54f` at 2px offset, including inside profile skins.

### Don't
- **Don't** add colour for decoration — saturation means link, action, or danger.
- **Don't** use `#ffd54f` as anything other than focus, and don't reach for it as a warning tone.
- **Don't** put ambient shadows on resting cards, or combine a shadow with a heavy border.
- **Don't** uppercase button or tab labels, and don't add letterspacing to body copy.
- **Don't** use white text on `#3e92cc` or `#4fc3f7` — contrast fails.
- **Don't** introduce a second typeface; hierarchy comes from size, weight and tracking within Roboto.
- **Don't** let a long word, address or hash widen the page: clip, wrap or scroll the element, never the layout.
- **Don't** set functional text below `--fs-2xs` (12px), and don't put a small red label on a dark surface: brand red is for fills and marks, `negative-clay` is for text.
