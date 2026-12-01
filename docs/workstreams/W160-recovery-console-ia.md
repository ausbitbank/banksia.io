# W160 — Recovery console information architecture

Date: 2026-12-01
Status: implemented, deployed and verified locally

## Scope

Restructure `/recovery` so the page leads with the current situation and one
next action instead of showing 18 cards of equal weight. No security behaviour,
authority check or feature was removed.

The page now has three modes and four tabs:

- **Checkup** — default; no urgent signal.
- **Incident** — recovery mode active, active recovery request or a critical
  finding.
- **Trustee** — an incoming request packet, or the signed-in account is the
  listed recovery account.

Tabs are **Overview**, **Review**, **Recover** and **Harden**. A tab with a
hidden critical or warning finding gets a status dot.

## Behaviour

### Hero

- One verdict, one plain-language summary and one primary action.
- The next action is derived from the same public state as the findings:
  active request, baseline mismatch, critical finding, recovery mode, missing
  trustee, missing owner proof, missing baseline, key age, then a calm fallback.
- The hero never hides a critical finding: the affected tab is marked and the
  primary action points at it.
- Recovery mode is shown in the hero when active, with the safety-controls
  shortcut.

### Tabs

- **Overview** — account safety facts, collapsed readiness checklist, top three
  signals, a six-event timeline preview, and a collapsed plain-language
  explainer.
- **Review** — all signals, full authority timeline, key reuse, key-age
  reminders and panic actions.
- **Recover** — owner-key drill, recovery account, trustee request, owner
  operation handoff, offline signer and owner templates.
- **Harden** — notifications, recovery mode, trusted baseline, printable card
  and key tools.

### Navigation and state

- Tabs are deep-linkable with `?view=review|recover|harden`.
- Mode changes choose a default tab on load: checkup → Overview, incident →
  Review, trustee → Recover. A manual tab choice is not overridden.
- Panels are kept alive, so a prepared offline packet survives tab switches.
- Existing actions (`open-owner-timeline`, `review-recovery-request`,
  `cancel-powerdown`, etc.) switch to the correct tab before scrolling.
- `prefers-reduced-motion` still controls scrolling; the new tab UI has no
  animation.
- Mobile: hero stacks, the four tabs remain visible and the status facts stack
  into one column.

## Components and services

| Area | Files |
| --- | --- |
| Mode, next action, tab alerts, action routing | `src/services/recoveryConsole.js` |
| Hero | `src/components/recovery/RecoveryConsoleHero.vue` |
| Tabs and status dots | `src/components/recovery/RecoverySectionNav.vue` |
| Page orchestration | `src/pages/recovery.vue` |
| Top-three signals | `src/components/recovery/RecoveryFindingsCard.vue` |
| Collapsed readiness checklist | `src/components/recovery/RecoveryStatusCard.vue` |
| Tests | `tests/unit/recovery-console.spec.js`, `tests/unit/recovery-page.spec.js`, `e2e/recovery.spec.js` |

## Verification

- `bun run lint` — clean.
- `bun run test` — **319 files / 2,981 tests passed**.
- `bun run build` — succeeded.
- `bunx playwright test e2e/recovery.spec.js --config=playwright.functional.config.js`
  — **9/9 passed**, including axe on all four tabs at 1440, deep links, recovery
  mode, offline signing, templates and 390px overflow.
- `bunx playwright test e2e/a11y.spec.js --config=playwright.config.js -g "axe clean: /recovery"`
  — **2/2 passed** at 1440 and 390.
- Manual browser check at 1440 and 390: Overview, Review, Recover and Harden
  render without page errors; a prepared offline packet survives tab switches.

## Deployment

- Deployed commit `117e513` with `ROOT="$PWD" ./scripts/deploy.sh` from a clean
  detached worktree at `/tmp/opencode/banksia-deploy-console`.
- Live build stamp: `20261201T114148Z-117e513d9539`.
- Backup: `hurgenburgen:~/banksia-backups/banksia.io-20261201T114129Z.tar.gz`.
- Live smoke: `/recovery`, `/recovery/@ausbitbank` and
  `/recovery/@ausbitbank?view=recover` return 200; `/settings/recovery` returns
  301. The live page shows the hero, all four tabs and their sections at 1440,
  has no horizontal overflow at 390, and produced no page errors.

## Remaining

- The owner-operation, templates and offline-signer cards are grouped in
  **Recover** but are still separate cards. Merging them into a single
  choose → review → sign → broadcast stepper is the next consolidation step.
- The recovery-account and owner-proof facts still appear in both the readiness
  card and their detailed Recover sections. They are no longer visible at the
  same time, but a later pass can make the readiness rows deep-link instead of
  repeating the copy.
- A11y coverage for every tab at 390 is handled by the recovery spec at 1440
  and by the route-level a11y spec at 390; a dedicated per-tab 390 axe run is
  not part of the regular suite.
