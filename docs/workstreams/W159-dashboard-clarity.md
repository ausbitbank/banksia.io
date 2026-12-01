# W159 — Creator dashboard clarity pass

Date: 2026-12-01
Status: implemented and verified locally

## Problems

- With a healthy relay configured, the top card still said "Automatic access is
  off". That is true only for the browser-tab watcher, but it sounded like the
  relay was broken.
- Relay status was buried under “Automatic access, keys and backups”.
- The access section opened with sequences, shards and byte counts.
- The page is long and had no quick way to move between members, content,
  earnings and settings.

## Shipped

- A **Member access** status card at the top:
  - **Automatic access via relay** when a relay is configured, with relay
    account, relay state, live health and certificate chips;
  - **Relay payment needed / refresh needed / needs attention** states in plain
    language;
  - **Access is watched by this tab** or **Access is manual** without a relay;
  - a **View relay details** action that opens and scrolls to the relay card.
- The tab watcher is now presented as a backup when a relay exists:
  - “Watch for payments in this tab too”;
  - status says “Backup watcher is off/on” instead of “Automatic access is off”;
  - copy explains the relay already handles access when the tab is closed.
- `nextStepFor` credits an active relay instead of warning that “nobody will
  issue” pending access.
- **Access updates** renamed **Member access**. It now shows active members,
  waiting members, the last update and who handles access. Sequence, sharding,
  byte size, signer, cleanup and bulletin internals moved under
  **Technical details**.
- “Issue grants” renamed **Update member access**; “Delete old access-update
  comments” renamed **Clean up old access updates** and moved under technical
  details.
- Advanced tools summary renamed **Relay, keys and backups**, and the relay
  section **Relay setup**.
- A compact jump nav links Overview, Members, Posts, Earnings and Settings.
- `deliveryStatusFor` is a pure helper with tests for relay, payment, refresh,
  unhealthy, tab-watcher and manual states.

## Verification

- `bunx vitest run tests/unit/vault-dashboard.spec.js` — **21 tests** passing.
- `bunx playwright test e2e/vault.spec.js --config=playwright.config.js` —
  **30/30** passing, updated for the new labels and collapsed technical details.
- `bun run build` — succeeded.
- ESLint clean for the changed files.

## Remaining

- The relay card still contains the full configuration and self-host handoff for
  technical users; it remains collapsed by default.
- The dashboard is still a single page; the jump nav is the lightweight
  alternative to tabs.
- No guided first-run wizard beyond the existing Next step card.
