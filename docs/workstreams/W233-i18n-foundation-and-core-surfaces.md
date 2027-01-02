# W233 — First-class i18n across the app

Date: 2027-01-01 (updated 2027-01-02)
Status: implemented with full Vue and service-string coverage in all 16 locales,
editorial tone/terminology review and translation contribution guide
completed, with unit, lint, build and onboarding E2E coverage. No live deployment
smoke recorded in this worktree record.

## Scope

Make locale a first-class setting end to end: complete the runtime, translate
every user-facing Vue surface and service string, localize formatting, and add
catalog checks that prevent drift across all 16 locales (`en`, `es`, `fr`,
`de`, `pt`, `ja`, `ko`, `zh`, `ru`, `uk`, `tr`, `id`, `it`, `nl`, `pl`, `vi`).

Affected routes and surfaces:

- Global document state (`<html lang>` and `<html dir>`) and Quasar's UI
  language pack.
- Every page and component under `src/pages` and `src/components` that renders
  literal copy, including shell navigation, account/menu flows, notifications,
  signing queue, settings, governance, wallet, markets, recovery, blog, social,
  dashboard widgets, community, lightning, moderation, Vault and wrapped views.
- Service and utility modules that return user-facing messages, including
  queue/authority, notifications, widget actions, smart-lock, stores, search,
  publishing, wallet tax pack, cost basis, treasury desk, and offline fallback.
- Config, theme and metadata modules evaluated in Node as well as the browser.

No signing authority, moderation policy, Vault cryptography or network protocol
changes.

## Shipped

### Runtime and formatting

- `src/i18n/index.js` exports `SUPPORTED_LOCALES`, `LOCALE_LOADERS`,
  `resolveLocale`, `detectLocale`, `localeTag`, `localeDirection`,
  `applyDocumentLang`, `loadLocale`, `setLocale`, `t`, `formatNumber`,
  `formatDate` and `formatRelativeTime`. English is in the main bundle; the 15
  other catalogues load lazily and stale loads cannot replace the active
  locale.
- `applyDocumentLang` sets `<html lang>` from the locale tag and `<html dir>`
  from the locale direction.
- `src/i18n/quasar.js` loads the matching Quasar language pack lazily, dedupes
  concurrent loads and ignores stale switches. `quasar.config.js` disables
  Quasar's HTML attribute writing so the boot file owns `lang`/`dir`.
- `src/boot/i18n.js` applies the locale before mount, syncs Quasar's language
  pack, watches locale changes and listens for cross-tab `storage` events on
  the saved locale key.
- `formatNumber`, `formatDate` and `formatRelativeTime` use the active locale
  tag; English dates use `en-GB` to keep the existing day-month-year UI style.
  Pluralised strings use `Intl.PluralRules` forms in every catalogue and
  include an `other` fallback.
- The i18n module is safe to import from Node scripts and config metadata:
  `detectLocale` falls back to `en` without `window`/`navigator`, and Node
  consumers import the explicit `*.js` entry.

### Complete catalogs and Vue coverage

- All 16 locale catalogs contain the same 15,948 keys in the same order, with
  matching value types, placeholders and plural categories.
- All rendered literal copy in `src/pages` and `src/components` now goes through
  `t()` / `$t()` or locale formatters. The remaining 14 Vue files contain only
  prop/layout wiring and no literal user-facing copy.
- Numbers, dates and relative times in touched surfaces use the locale
  formatters rather than manual English suffixes or `toLocaleString` calls.
- Runtime plumbing covers generated static fallbacks:
  `public/statics/offline-i18n.js` and `public/statics/boot-i18n.js` localize
  the offline page and boot shell, and the service worker precaches them.

### Service and offline strings

- `src/services/notifications.js`, `src/services/queue/queue.js`,
  `src/services/queueAuthority.js` and `src/services/widgetActions.js` return
  translated messages instead of hardcoded English.
- Smart-lock, account/store boot paths, search, publishing, recovery,
  governance, community, lightning and wallet service strings are translated;
  wallet tax-pack notes/statuses, cost-basis warnings/reasons and treasury-desk
  validation/preflight messages are covered without changing their rendered
  English output.
- Treasury broadcast preflight de-duplicates verification errors by
  message-equality against the same localized templates instead of
  English-only regular expressions, so non-English locales cannot double-report
  errors.
- Confirmation and moderation dialogs, guard/authority notices, empty/error
  states and toast messages follow the active locale.

### Checks

- `scripts/check-i18n.mjs` (wired into `bun run i18n:check` and `bun run lint`)
  verifies locale registry/loader parity, Quasar pack availability, catalog key
  order and parity, duplicate keys, empty values, placeholder parity, plural
  `other` forms and static `t()`/`$t()` references.
- `tests/setup.js` injects global `$t`, `$formatNumber`, `$formatDate` and
  `$formatRelativeTime` mocks backed by the real catalog so component tests
  exercise translated output.

### Tone, terminology and contribution guide

- Reviewed all fifteen non-English catalogs for address register, core
  terminology, untranslated English leakage, plural/gender agreement and
  date/unit wording. The review corrected 2,492 catalog values across `es`, `fr`,
  `de`, `pt`, `ja`, `ko`, `zh`, `ru`, `uk`, `tr`, `id`, `it`, `nl`, `pl` and
  `vi`.
- Register is documented and consistent: informal `tú` (`es`), formal `vous`
  (`fr`), informal `du` (`de`), Brazilian `você` (`pt`), informal `tu` (`it`),
  informal `je` (`nl`), informal `ty` (`pl`), formal `вы` (`ru`), formal `ви`
  (`uk`), formal `siz` (`tr`), `Anda` (`id`), polite です/ます (`ja`), polite
  합니다/하세요 (`ko`), `你/你的` (`zh`) and neutral `bạn` (`vi`).
- Core terms are unified per locale and documented in
  [`docs/TRANSLATIONS.md`](../../docs/TRANSLATIONS.md), which also covers catalog
  layout, placeholders, plural rules, protected brand/technical terms, the
  review checklist and adding a locale. `CONTRIBUTING.md` and `README.md` link to
  it.
- Fixed source-adjacent copy anomalies found during review: the limit-order
  summary no longer reads `min` as minutes, login account labels and Keychain
  hostname/spacing typos are localized, and French `posts` prose now uses
  `publications` with agreement. Vietnamese `witness` and `block` copy uses
  `nhân chứng` and `khối` while preserving `Magi Blocks` and placeholder names.

## Authority and privacy

No signing authority or key handling changed. Queue authority, Vault and
treasury preflight checks remain fail-closed; translation only changes message
text. Locale persistence continues to use the existing local storage key. The
offline fallback scripts embed only static catalog strings and add no network
calls or telemetry.

## Verification

- `node scripts/check-i18n.mjs` — clean: 16 locales, 15948 keys, 15291 static
  references.
- `bun run lint` — clean (eslint, theme tokens, ARIA labels, i18n, security
  sinks and docs).
- `bun run test` — 530 test files passed, 5317 tests passed.
- `bun run build` — succeeded (`20270102T015350Z-a44ab41cdba5` on the review
  worktree).
- `node scripts/e2e-run.mjs --config=playwright.functional.config.js e2e/onboarding.spec.js`
  — 5 passed, including saved Japanese and Spanish locale switching, English
  persistence, and the signed-in Spanish account menu, notifications panel and
  signing queue.
- No live deployment smoke is recorded in this record; `scripts/deploy.sh` and
  `scripts/verify-deploy.mjs` are the release gate.

## Remaining work

- Native-speaker proofreading is still recommended for idiom and domain tone;
  the editorial review completed 2027-01-02 covers register, terminology,
  placeholders/plurals and untranslated leakage.
- Add component/E2E tests for plural, RTL and offline fallback rendering.
- Locale-prefixed routes and a right-to-left interface locale remain deferred
  from W176.
- Keep `scripts/check-i18n.mjs` in CI and update the translation guide when the
  glossary or locale set changes.
- Developer-only canonical JSON serialization errors in `treasuryDesk.js`
  remain untranslated because they are internal invariants, not user copy.
