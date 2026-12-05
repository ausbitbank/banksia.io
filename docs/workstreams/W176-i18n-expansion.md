# W176 — Expanded interface localisation

Date: 2026-12-02
Status: implemented and verified locally, deployment pending

## Goal

Grow the W171 spike from two languages and one home-page surface into a
maintainable interface layer: sixteen locales, translated site chrome, settings,
the command palette and the shared UI shell, with plural selection and
locale-aware number, date and relative-time formatting. Posts always stay in the
language their author wrote.

## Locales

English is the source dictionary. The fifteen translated locales are:

| Code | Language | HTML tag |
| --- | --- | --- |
| `en` | English | `en` |
| `es` | Español | `es` |
| `fr` | Français | `fr` |
| `de` | Deutsch | `de` |
| `pt` | Português (Brasil) | `pt-BR` |
| `ja` | 日本語 | `ja` |
| `ko` | 한국어 | `ko` |
| `zh` | 简体中文 | `zh-Hans` |
| `ru` | Русский | `ru` |
| `uk` | Українська | `uk` |
| `tr` | Türkçe | `tr` |
| `id` | Bahasa Indonesia | `id` |
| `it` | Italiano | `it` |
| `nl` | Nederlands | `nl` |
| `pl` | Polski | `pl` |
| `vi` | Tiếng Việt | `vi` |

Regional tags resolve to the closest supported locale (`fr-CA` → `fr`,
`pt-PT` → `pt`, `zh-CN`/`zh-Hans` → `zh`, `in` → `id`). Traditional Chinese
tags deliberately fall back to English rather than showing a Simplified
dictionary. Unknown tags fall back to English.

## What changed

- `src/i18n/index.js` now loads sixteen dictionaries and provides:
  - `resolveLocale` / `localeTag` for regional and legacy tags.
  - reactive `locale`, `setLocale`, `applyDocumentLang` and `t`.
  - plural selection through `Intl.PluralRules` (`{ one, few, many, other }`
    objects where the language needs them).
  - `formatNumber`, `formatDate` and `formatRelativeTime` through `Intl`.
  - lazy per-locale chunks: English ships with the main chunk, every other
    dictionary is imported on demand. Startup only pays for the active locale.
- `src/i18n/messages/*.js` — one flat catalog per locale, all 457 keys and all
  interpolation placeholders matching `en.js`.
- `src/boot/i18n.js` — applies the document language at startup, keeps
  `<html lang>` in sync, and exposes `$t`, `$locale`, `$formatNumber`,
  `$formatDate` and `$formatRelativeTime` to templates.
- `src/layouts/MainLayout.vue` — skip link, header actions, drawer quick links,
  Explore/Tools/Community navigation, footer and footer metadata use `t()`.
- `src/components/settings.vue` and
  `src/components/settings/SmartLockDeviceCard.vue` — every settings section,
  image-proxy option and hint, SmartLock card, dialog and notification.
- `src/components/CommandPalette.vue` — palette chrome, groups, static command
  catalog, personal shortcuts, actions, account/tag jumps and recent searches.
  The English catalog still drives search ranking; display strings resolve
  through stable key ids.
- `src/components/ui/` — `ErrorBoundary`, `BackToTop`, `RecoveryModeBanner`,
  `DataNotice` and `KeyboardShortcuts` (including the `g` destination map).
- Home header, quick links and guest onboarding keep their existing keys and
  now work in every locale.
- `src/utils/contentLanguage.js` resolves the language of user-authored
  content in order: `json_metadata.language`, a Hive language tag (`cn`, `jp`,
  `kr`, `tw`, …), then a conservative script check for Han, Kana, Hangul,
  Greek, Hebrew, Thai, Georgian and Armenian. Latin text is never guessed.
- Post, blog and comment bodies carry their own `lang` and direction;
  `dir=auto` handles right-to-left content even when no language is known.
  Code inside RTL prose stays left-to-right.
- Page metadata, `hreflang`, `og:locale` and JSON-LD `inLanguage` now use the
  resolved content language on the apex post page, blog post page and the edge
  metadata rewrite. Unknown content language omits the claim instead of
  defaulting to English.
- The composer has an explicit Post language select (Auto plus every interface
  locale), stored as `json_metadata.language` and round-tripped through drafts,
  history and edits.
- Browser locale detection uses the full `navigator.languages` preference list,
  and the document direction follows the active interface locale.
- Every interface locale code is reserved as a blog label, so a future locale
  subdomain or path prefix cannot collide with an account blog.

## Deliberately still English

- User-authored posts, comments, blogs, custom pages and advertisements.
- Account names, chain operation names and Hive authority labels
  (`Posting`, `Active`, `Memo`) where they are protocol terms.
- External community links and affiliate captions, which are mostly proper
  names and domains.
- Account-menu, notification and signing-queue panels are outside this pass;
  they are the next coherent surface.
- No RTL interface locale is included yet, so the interface stays `ltr`.
  User-authored content is direction-aware (`dir=auto` or the resolved content
  language).
- Locale-prefixed interface URLs remain follow-up work; content language is now
  expressed through `lang`, `hreflang`, `og:locale` and JSON-LD.

## Translation maintenance

- Edit `src/i18n/messages/en.js` first, then add the same key to every locale.
- Plural values are objects keyed by `Intl.PluralRules` categories. The
  fallback order for a missing category is `other`, then `one`.
- `tests/unit/i18n.spec.js` fails if a locale is missing a key, changes a value
  type or drops/renames an interpolation placeholder.
- Search keywords in the command catalog remain English so the existing
  ranking tests and aliases keep working; localised labels and descriptions are
  display-only.

## Verification

- `bun run lint` — clean.
- `bun run test:fast` — **3,059 passed, 49 skipped across 330 files**.
- `bun run test` — **3,109 passed across 330 files**, including slow coverage.
- `bun run build` — production build succeeds. English plus the i18n core is
  ~8 KB gzip; the previous all-locale static bundle was ~97 KB gzip.
- `bun run perf:check` — passed after a deliberate budget refresh of 5–10 KB
  per route for the locale layer.
- `bun run test:e2e` — the last complete run reached **217 passed of 219** with
  two transient live-network flakes (wallet recipient lookup and a profile-skin
  account fetch); both passed on a targeted rerun.
- Focused onboarding E2E — **4 passed**: Spanish switch, English switch and
  persistence after reload, plus a saved Japanese choice that loads the
  non-Latin chunk and stays axe-clean at 1440px.
- Axe checks at 1440px and 390px for the affected home, settings and palette
  surfaces.

## Authority and privacy impact

- No signing, payment, authority, crypto or moderation code changed.
- The only persistence remains the `banksia_locale` string in local storage.
- No request is sent to a translation service; all dictionaries ship with the
  app.
- Post content and author languages are untouched.
