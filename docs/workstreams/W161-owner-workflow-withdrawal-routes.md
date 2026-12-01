# W161 — Owner workflow and withdrawal routes

Date: 2026-12-01
Status: implemented, deployed and verified locally

## Scope

Two follow-ups from W160:

1. consolidate the owner operation, multisig templates and offline signer into
   one workflow instead of three stacked cards;
2. read, display and warn on vesting withdrawal routes, including route changes
   in the authority timeline and an active-authority cancel action.

No security model changed. Route cancellation is a normal active-authority
queue item; no owner key is requested.

## Behaviour

### Owner workflow

- `OwnerWorkflow.vue` wraps the three existing components in one section:
  - **1 Prepare** — `OwnerOperationPanel`.
  - **2 Sign & broadcast** — `OfflineSignerPanel`, disabled until an operation
    exists.
  - **Templates** — `OwnerTemplateCard`.
- The workflow header says “Change owner keys”, explains the path, and shows
  `Step 1 of 3` or `Operation ready`.
- Preparing an operation enables step 2 without remounting it. Panels are kept
  alive, so the prepared packet survives sub-tab switches.
- Each operation mode now explains when to use it. **Replace owner** is for a
  key you still control; **Complete recovery** is only after a trustee files a
  request and needs a new owner key plus a previous owner key under 30 days.
- The operation download is labelled **Download operation JSON** and
  `ausbitbank-owner-operation.json`, with a note that it is not the offline
  signing packet.
- The signing packet download is labelled **Download signing packet +
  instructions** and ends in `-owner-signing-packet.json`.
- The offline signer script detects an operation JSON and tells the user to go
  to **2 Sign & broadcast → Prepare offline packet**. It also refuses an
  already-signed transaction.
- Applying a template switches back to **1 Prepare** and places the authority in
  the owner handoff.
- The recovery page delegates `setMode`, `applyOwnerKey` and `applyKeySet` to the
  workflow ref, so the existing finding actions and key-tool handoff still work.
- The Recover tab now shows one owner workflow block instead of three cards.

### Trustee mode

- A signed-in trustee sees only the trustee request packet and filing controls.
  The owner drill, recovery-account card and owner workflow are hidden, with a
  clear note that owner operations are not theirs to sign.
- A signed-in viewer who is neither the account nor the trustee sees an explicit
  “signed in as @x, not @account” warning above the owner workflow.

### Trustee request link

- The tab query sync now preserves the URL hash. Previously, opening
  `/recovery/request#recovery=…` could lose the packet when the console switched
  to the trustee tab, which made the link look like the owner’s creation form.
  The packet now survives tab changes and reloads.
- Filing a request or cancellation queues the operation under the signed-in
  trustee with active authority, opens the signing queue automatically and
  shows an **Open signing queue** button for later.
- The queue is the broadcast step: Keychain/HiveAuth prompt for the trustee’s
  active key, or SmartLock/paused auto-send waits for an explicit press.

### Withdrawal routes

- `condenser_api.get_withdraw_routes` is read with the other recovery reads.
  A failed read is shown as a partial error, and the checklist says “unknown”
  rather than “clear”.
- The **Review** tab lists every route with destination, percent and whether it
  pays VESTS. External routes get a **Queue cancel** button.
- `set_withdraw_vesting_route` was added to the recovery history filter. The
  authority timeline now shows “Withdrawal route changed” or “Withdrawal route
  removed” with the destination and percent.
- A route to another account creates:
  - a warning finding (`Withdrawal routes divert Hive Power`),
  - an exposure item counted in “Stop the bleeding”,
  - a readiness checklist warning (`Withdrawal routes point to you`),
  - the cancel action `review-withdraw-routes` → Review → Panic card.
- Cancelling queues `set_withdraw_vesting_route` with `percent: 0` for that
  destination. It does not touch other routes.
- A route that points back to the account is displayed but does not warn.

## Components and services

| Area | Files |
| --- | --- |
| Owner workflow | `src/components/recovery/OwnerWorkflow.vue`, `src/pages/recovery.vue` |
| Withdrawal reads | `src/services/api.js` (`apiGetWithdrawRoutes`) |
| Route builders | `src/services/recoveryOperations.js` |
| Exposure/checklist/timeline | `src/services/accountRecovery.js` |
| Route display/cancel | `src/components/recovery/PanicActionsCard.vue` |
| Action routing | `src/services/recoveryConsole.js`, `RecoveryFindingsCard.vue` |
| Tests | `tests/unit/accountRecovery.spec.js`, `recoveryOperations.spec.js`, `recovery-page.spec.js`, `e2e/recovery.spec.js` |

## Verification

- `bun run lint` — clean.
- `bun run test` — **320 files / 2,990 tests passed**.
- `bun run build` — succeeded.
- `bunx playwright test e2e/recovery.spec.js e2e/witness-key.spec.js
  --config=playwright.functional.config.js` — **12/12 passed**, including:
  - the owner workflow sub-tabs,
  - offline packet preparation,
  - a trustee opening a request link, queueing the request and seeing the
    signing queue open,
  - a mocked external withdrawal route with its warning and cancel button,
  - axe on the recovery tabs at 1440,
  - 390px overflow.
- A11y route checks — **2/2 passed** for `/recovery` and
  `/recovery/@ausbitbank` at 1440 and 390.
- Live build stamp: `20261201T133545Z-375732b9a9e2`.
- Backup: `hurgenburgen:~/banksia-backups/banksia.io-20261201T133526Z.tar.gz`.

## Live smoke

- `/recovery/@ausbitbank` renders the owner workflow with
  **1 Prepare / 2 Sign & broadcast / Templates**.
- A trustee request link keeps its `#recovery=` packet, shows
  **You are the trustee**, and **Queue recovery request** opens the signing
  queue with `request_account_recovery` owned by `@ausbitbank`.
- With a mocked external withdrawal route, the live page shows the warning
  finding, the route row (`@attacker · 50%`) and **Queue cancel**.
- Switching to **2 Sign & broadcast** shows the offline signer.
- 390px viewport has no horizontal overflow and no page errors occurred.

## Remaining

- The owner workflow still renders each step as a card inside the section. That
  is intentional: one card visible at a time, no nested card chrome.
- Withdrawal-route history is read from the node's filtered account history. A
  node that rejects the operation filter falls back to unfiltered history, as
  the rest of the timeline does.
- A route change made in the same block as the page load may appear only after
  the next refresh; there is no live block subscription.
