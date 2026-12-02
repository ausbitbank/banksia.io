# W171 — Scoped i18n spike: English and Spanish home onboarding

Date: 2026-12-02
Status: implemented and verified locally, deployment pending

## Goal

Prove a small, safe i18n path without turning the application into a
half-translated mixture. This spike translates one coherent surface — the home
header, quick links and guest onboarding — into Spanish, remembers the choice,
and marks the translated regions with `lang="es"`. Posts always stay in the
language their author wrote.

## What changed

- `src/i18n/index.js` (new):
  - English and Spanish dictionaries for the home eyebrow, title, tagline,
    eight quick-link labels and the guest onboarding copy.
  - `resolveLocale` maps any `es*` tag to Spanish and everything else to
    English.
  - `locale` detects a saved `banksia_locale` choice, otherwise the browser
    language.
  - `setLocale` persists the choice and `t` falls back to English for missing
    keys and supports `{name}` interpolation.
- `src/pages/Index.vue` — home header, quick links and the customise label use
  `t`; the translated header and nav carry `:lang`.
- `src/components/onboarding/GuestWelcome.vue` — title, body, about link,
  dismiss and CTA use `t`; the section carries `:lang`.
- `src/components/settings.vue` — an **Interface language** select in
  Appearance, with a hint that this preview covers the home explainer and quick
  links only.
- Tests: `tests/unit/i18n.spec.js` (new), the Spanish `GuestWelcome` case in
  `tests/unit/guest-welcome.spec.js`, and a new language/persistence/axe test
  in `e2e/onboarding.spec.js`.

## Deliberately not translated

- Dashboard widget labels, the rest of the app, posts, comments, advertisements
  and user-authored blog content.
- The document `<title>` and page metadata stay English in this preview.
- No pluralisation framework, RTL layout or locale-aware number/date layer yet.
- Post language is never changed or inferred.

## Verification

- `bun run lint` — clean (ESLint, theme tokens, ARIA labels).
- `bun run test` — **3,082 tests across 328 files**, all passing.
- `bun run build` — succeeded.
- `bun run test:e2e:full` — **302 passed, 0 failed, 0 flaky**.
- Targeted onboarding suite — **3 passed**, including Spanish rendering,
  switching back to English, persistence after reload and axe at 1440/390.
- `bun run perf:check` — passed; no budget refresh was needed.

## Authority and privacy impact

- No signing, payment, authority, crypto or moderation code changed.
- The only new persistence is the locale string in local storage; no account or
  chain data is read and no request is sent to a translation service.
- Post content and author languages are untouched.

## Why this is a spike

The translation layer is intentionally small. A full rollout needs a review of
every interface string, pluralisation, date/number formatting, locale-aware
metadata, RTL support and a translation maintenance workflow. This record
proves the mechanism and the `lang`/persistence/fallback behaviour without
creating a large mixed-language surface.

## Deployment

Pending. Fill in the live build id, backup and rollback command after deploy.
