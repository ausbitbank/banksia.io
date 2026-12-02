# W163 — Link the existing Permissions editor from recovery

Date: 2026-12-02
Status: implemented, deployed and verified locally

## Scope

The account page already has a working active/posting key and account-authority
editor. It was only reachable by opening an account and scrolling to
**Permissions → Authorities**. The recovery console now links to it instead of
duplicating it.

This is a linking change, not a second editor. The account page remains the
single place that queues active/posting authority changes.

## Behaviour

- The account **Authorities** card now has `id="authorities"`, so
  `/@account#authorities` deep-links to it. The router already scrolls to a hash
  with an 84px header offset.
- The recovery **Harden** tab has a new **Existing Permissions editor** card:
  - explains which tools cover which change,
  - links to `/@account#authorities`,
  - links back to the owner workflow,
  - says the Permissions editor queues an active-authority update.
- The **Owner workflow** footer now links to the same Permissions editor for
  active/posting changes.
- The `edit-active-authority` finding action now routes to
  `/@account#authorities` instead of the top of the account page.
- The recovery page still does not edit active/posting authorities itself. The
  existing account editor remains the source of truth and keeps its own
  authority checks and queue behaviour.

The permission map shown on the card:

| Change | Tool | Authority |
| --- | --- | --- |
| Active / posting keys and account authorities | Permissions editor | Active |
| Owner key or threshold | Owner workflow / Keychain Change Keys | Owner |
| Memo key | Full key reset in the owner workflow | Owner |
| Recovery account | Owner workflow | Owner, 30-day delay |

## Components

| Area | Files |
| --- | --- |
| Account anchor | `src/pages/account.vue` |
| Link card | `src/components/recovery/KeyChangeToolsCard.vue` |
| Owner workflow footer | `src/components/recovery/OwnerWorkflow.vue` |
| Page wiring and action routing | `src/pages/recovery.vue` |
| Tests | `tests/unit/recovery-page.spec.js`, `e2e/recovery.spec.js` |

## Verification

- `bun run lint` — clean (including the theme-token and ARIA-label checks).
- `bun run test` — **322 files / 3,015 tests passed**.
- `bun run build` — succeeded.
- `bunx playwright test e2e/recovery.spec.js e2e/witness-key.spec.js
  --config=playwright.functional.config.js` — **13/13 passed**, including:
  - the Harden link has `href="/@ausbitbank#authorities"`,
  - clicking it opens the account page and the `#authorities` card is visible,
  - the recovery tabs, offline signer, trustee queue and withdrawal route tests
    still pass.
- Axe — `/recovery`, `/recovery/@ausbitbank` and `/@ausbitbank` pass at 1440
  and 390.
- Live build stamp: `20261201T235832Z-fb73dbf59818`.
- Backup: `hurgenburgen:~/banksia-backups/banksia.io-20261201T235810Z.tar.gz`.
- Live smoke: the Harden link resolves to `/@ausbitbank#authorities`, clicking
  it opens the account page with the Authorities card visible, and no page
  errors occurred.

## Remaining

- The account Authorities editor remains active/posting only. Owner and memo
  changes still use the owner workflow or an external owner-capable tool.
- The recovery Harden tab is still shown to a signed-in trustee. It is read-only
  for them because the Permissions editor requires the account owner, but a
  later pass could hide obviously owner-only maintenance from trustee mode.
