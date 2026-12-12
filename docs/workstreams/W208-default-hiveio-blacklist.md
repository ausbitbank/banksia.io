# W208 — Default @hiveio warning list

Date: 2026-12-07
Status: implemented

## Scope

Apply the on-chain blacklist published by `@hiveio` as a local, default-on
warning list. Show it in `/settings/moderation` with the other list sources and
let the viewer turn it off.

The list is a normal Hive `follow` relationship with `blacklist` in `what`.
At the time of implementation it contains 32 names and is described on
`@hiveio`'s profile as “Phishing and Scam Attacks - Hidden”.

## Behaviour

- Read with `bridge.get_follow_list`:
  `{ observer: "hiveio", follow_type: "blacklisted" }`.
- Default on for guests and signed-in viewers. The state is read at boot,
  cached for 5 minutes with a 30-day localStorage fallback, and fails open.
- A match is part of the **phishing safety floor**, not a separate content
  category: it collapses the item, disables its links and media, and keeps the
  per-item reveal. Direct viewer blacklist entries and explicitly followed
  blacklist lists remain separate warning labels.
- The list is bundled as a small seed so a cold cache or failed fetch is still
  protected; a successful live read replaces the seed, including removals.
- The visible refresh loop is shared across tabs and visibility-aware: the
  small `@hiveio` list is checked about once a minute and the large
  `@hive.blog` list every five minutes, with one shared snapshot in
  localStorage. Hidden tabs do not poll.
- `bun run moderation:latency` watches new `@hiveio` follow operations and
  reports how long the public bridge takes to expose them. Use it to decide
  whether a chain-direct indexer is needed.
- No chain writes. The client never auto-subscribes or broadcasts a follow.
  A viewer who wants the subscription visible to other apps can still use the
  existing Subscribe action on the discovery card.
- The per-account/guest toggle lives in the moderation policy as
  `defaultBlacklist.enabled` and is included in policy export/import.
- The `@hiveio` list is also added to the curated discovery directory and to
  the dashboard/recovery account-safety sources.

## Files

| File | Role |
| --- | --- |
| `src/services/defaultBlacklist.js` | Cached read, normalization, shared state, toggle support |
| `src/boot/safetyFloor.js` | Starts the cached read with the safety floor |
| `src/services/moderationContent.js` | `default-blacklist` layer and label reason |
| `src/services/moderationSettings.js` | Default-on policy field and normalization |
| `src/stores/moderation.js` | `defaultBlacklistEnabled`, setter, decision wiring |
| `src/mixins/moderation.js` | Guest and signed-in decision wiring |
| `src/pages/moderation.vue` | Section, toggle, list card and discovery copy |
| `src/services/moderationLists.js` | Discovery card |
| `src/services/accountSafety.js` | Warning source and correct follow-type mapping |

## Tests

- `tests/unit/default-blacklist.spec.js` — normalization, cache, load, fail-open and cap.
- `tests/unit/moderation-policy.spec.js` — safety-floor collapse, provenance and source opt-out.
- `tests/unit/moderation-store.spec.js` — default application and persisted toggle.
- `tests/unit/moderation-settings.spec.js` — default-on schema and opt-out.
- `tests/unit/accountSafety.spec.js` — source catalogue and follow-type mapping.
- `e2e/moderation.spec.js` — section, toggle, discovery count and persistence.

## Notes

The account-safety readers previously passed the display type (`mute` /
`blacklist`) straight into `fetchModerationListNames`, which expects Hive follow
types (`muted` / `blacklisted`). `safetySourceFollowType()` now centralizes the
mapping so the new source and the existing ones read the correct list.
