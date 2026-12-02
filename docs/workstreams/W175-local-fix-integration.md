# W175 — Queue, moderation, comment and palette fixes

Date: 2026-12-02
Status: implemented and verified locally

## Scope

Four focused fixes that were developed on a local branch and integrated onto
current `master`:

1. **Queue labels for `custom_json`.** Sent toasts and queue rows no longer fall
   back to “App action” for every `custom_json`. Follows, reblogs, community
   subscriptions, notification markers, Hive Engine writes, Vault key updates,
   RC delegation and keepsats get plain-language labels and summaries; unknown
   apps keep their namespace id.
2. **Impersonation defanging.** The raw-text phishing scan normalises
   percent-encoding, full-width characters and URL dot variants, so references
   such as `claim-hive%2Eblog` and `claim-hive。blog` are detected. A link whose
   text claims `hive.blog` while the destination is another host is defanged;
   internal, relative and real `hive.blog` links stay clickable.
3. **Comment reputation.** `bridge.get_discussion` returns an already-scaled
   display score while condenser content returns the raw chain value. The
   formatter now treats values below the raw scale as display scores instead of
   clamping every comment to the 25 floor.
4. **Command palette focus.** QDialog deferred autofocus until its transition
   ended, dropping the first keys typed after `Ctrl/⌘ K`. The native input is
   focused on the next tick so the palette is ready immediately.

No signing, authority, payment or moderation-policy decision changed.

## Components

| Area | Files |
| --- | --- |
| Queue labels | `src/services/queue.js`, `src/components/queue.vue` |
| Link defanging | `src/services/blockedLinks.js`, `src/components/render.vue` |
| Comment reputation | `src/services/comments.js` |
| Palette focus | `src/components/CommandPalette.vue` |
| Tests | `tests/unit/queue.spec.js`, `tests/unit/blocked-links.spec.js`, `tests/unit/render-embeds.spec.js`, `tests/unit/comments.spec.js`, `e2e/search.spec.js` |

## Verification

- `bun run lint` — clean.
- `bun run test:unit` — **329 files / 3,095 tests** passing.
- `bun run build` — succeeded.
- Targeted Playwright: `actions`, `moderation`, `search`, `lightning` and
  `keyboard` specs all passing.
- Full functional Playwright suite — 218/219 passing; the single
  `themes.spec.js` failure was a live Hive API response returning HTML and
  passed on an isolated re-run.
- Deployed on 2026-12-02 at `20261202T131025Z-32c035e233e9`.
