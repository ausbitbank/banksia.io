# W196 — Composer visual editor (full WYSIWYG)

Date: 2026-12-05
Status: implemented and verified locally; deployed in production build
`cd96d303` (2026-12-07).
Base: `66bbaf42` plus the W195 exploration record.

## Scope

A fourth composer mode, **Visual**, that edits the same Markdown body through a
rich text surface while keeping Markdown canonical for publishing. The existing
Write, Split, Preview and HTML-source modes are unchanged.

- Full Tiptap editor with headings, emphasis, underline, strikethrough, links,
  images, bullet/ordered/task lists, blockquotes, fenced code blocks with a
  language, horizontal rules and tables with alignment.
- Raw HTML (`<center>`, iframes, 3Speak/social embeds, styled inline spans) is
  preserved byte-for-byte across Markdown, Visual and HTML modes.
- Paste and drop: images open the existing upload dialog; pasted HTML is
  converted through the same bridge so embeds and styled content survive.
- Undo/redo, autosave, the leave guard and the draft schema are unchanged.

## Components

- `src/components/VisualEditor.vue` — lazy Tiptap editor, formatting commands,
  table controls, raw-HTML node views, paste/drop handling and the debounced
  Markdown/HTML emit.
- `src/utils/visualMarkdown.js` — Markdown/HTML ↔ Tiptap bridge, raw HTML
  sentinels, task-list normalisation, tier-safe raw node definitions.
- `src/pages/compose.vue` — Visual mode option, toolbar routing, upload/emoji/
  snippet routing, source-mode conversion and error fallback.
- `tests/unit/visual-markdown.spec.js` — Markdown/HTML round-trip coverage.
- `e2e/actions.spec.js`, `e2e/a11y.spec.js` — visual mode, HTML source, table,
  task list and axe coverage.

## Architecture

Tiptap 3 and `@tiptap/markdown` are loaded only when Visual mode is first
rendered, so the compose route does not pay for them on a normal visit.

- `StarterKit` provides the core schema, history, link and underline.
- `@tiptap/extension-image`, `extension-table`, `extension-task-list` and
  `extension-task-item` provide the remaining Markdown constructs.
- `@tiptap/markdown` parses and serialises the document. The document body is
  always converted back to Markdown before it reaches `draft.body`.
- A custom `rawHtml`/`rawHtmlInline` node pair stores raw HTML. Block HTML gets
  an atomic card; inline HTML gets a small `HTML` badge. The editor never
  executes the stored markup; the existing preview/renderer still sanitises it.
- `prepareMarkdownForVisual` protects inline HTML with private-use sentinels
  before Tiptap parses Markdown and restores them as raw nodes afterwards.
  Block HTML is intercepted by the custom Markdown token handler.
- HTML source mode is parsed through `prepareHtmlForVisual`, which keeps known
  Markdown tags editable and replaces unknown or styled wrappers with raw nodes.

## Parity and limits

- **Markdown ↔ Visual** is round-trip tested, including tables, task lists,
  fenced code languages, links, images and underline.
- **HTML ↔ Visual** preserves unknown block and inline markup. HTML mode remains
  the raw source editor; Visual mode shows raw markup as non-editable cards.
- **Raw HTML is preserved, not visually editable.** Editing inside an `<iframe>`
  or `<center>` block still happens in Markdown or HTML mode. This is deliberate:
  executing author HTML inside the editor would widen the XSS surface.
- Grammar check, dictation and the heading outline stay in Write/Split mode.
  They depend on textarea offsets and are hidden in Visual mode.
- Gallery/grid insertion, GIF search, 3Speak upload, per-post analytics and the
  cross-client metadata broadcast check remain issue #82 follow-ups. This
  workstream is the WYSIWYG gap only.

## Round-trip hardening (follow-up)

A live report showed that opening a large existing post, switching to Visual and
back repeatedly, added blank lines and `&nbsp;` even without editing. Three
fixes close that:

- **No-op switches do not serialize.** The editor tracks a dirty flag; leaving
  Visual mode only emits Markdown/HTML after a real edit. Merely viewing a post
  leaves `draft.body` byte-identical.
- **Raw HTML keeps no trailing blank lines.** Marked appends the blank lines
  after a block HTML token to its text; the raw node now trims them, so repeated
  parse/serialize cycles are stable.
- **Deliberate `&nbsp;` lines survive.** Standalone `&nbsp;` spacer lines are
  represented as an atomic spacer node and serialize back as `&nbsp;` instead of
  being folded into extra blank lines or `&nbsp;` runs.

Regression coverage: `visual-markdown.spec.js` repeated round-trips raw HTML,
blank lines and spacer lines; `actions.spec.js` toggles Visual/Write four times
without editing, then once with a real edit, and asserts the body is unchanged
and stable.

## Security

- Markdown is still the only canonical published body; Visual mode does not
  store HTML or editor DOM.
- Raw HTML is stored as inert text and rendered as a card. The preview and the
  published post continue through `render.vue` and DOMPurify.
- Link insertion validates `http(s)` and `mailto`; image insertion uses the
  existing upload/proxy path.
- No signing, authority, queue, payment or Vault behaviour changed. The visual
  editor cannot publish by itself.

## Performance

- `VisualEditor` is an async chunk: **510.4 KB raw / ~158 KB gzip / ~137 KB
  Brotli**. It is not loaded on a normal `/compose` visit or by the perf check.
- `bun run perf:check` passed; `/compose` measured 575.6 KB total against the
  605 KB budget. Initial JS is unchanged.
- The compose static graph gains only the small async-component reference and
  the visual-mode integration.

## Verification

- `bun run lint` — clean apart from the pre-existing `src/services/market.js`
  unused-variable warning.
- `bun run test` — 394 files, **3,636 tests passed**.
- Targeted E2E: visual Markdown round-trip, HTML source round-trip, source-mode
  conversion, table/task list insertion and the visual axe check — all passed.
- Full functional Chromium suite: **265 passed**; three unrelated keepsats/
  witness tests failed under the parallel run and passed when re-run in
  isolation (live-data flake, not this change).
- `bun run build` — succeeded.

## Follow-ups

- Gallery/grid insertion and portable gallery metadata.
- GIF search and 3Speak upload.
- Composer/per-post analytics.
- A real `condenser_api.get_content` cross-client metadata check.
- Optional table/link selection bubbles and a live preview beside Visual mode.
