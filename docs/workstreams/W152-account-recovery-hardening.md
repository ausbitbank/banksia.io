# W152 — Account recovery hardening: offline signing, alerts and rotation

Date: 2026-12-01
Status: implemented, deployed and verified locally

## Scope

Finish the remaining items from the W139 account recovery and key-safety
workstream without adding owner-key custody to the live origin:

1. an offline owner signer that consumes the public owner-operation packet;
2. opt-in browser notifications with an always-on in-app fallback;
3. printable recovery cards and locally rendered QR codes;
4. multisig owner templates;
5. key-age and rotation reminders;
6. a recovery-mode session flag for the signing queue;
7. a SmartLock device/session review;
8. local authority-change alerts for watched accounts;
9. a documented Hive testnet recovery smoke (not executed).

## Behaviour

### Offline owner signer

- `OfflineSignerPanel.vue` takes the exact operation prepared in
  `OwnerOperationPanel.vue` and builds a complete unsigned transaction with
  TAPOS (`ref_block_num`, `ref_block_prefix`) and a 15-minute to 4-hour expiry.
- The exported packet contains the public transaction, the chain id, the exact
  32-byte signing digest, the pre-broadcast transaction id, the expected public
  owner keys and step-by-step instructions.
- The panel shows the exact steps in the page, a copyable run command, a
  "Download signer script" button that exports the deployed
  `scripts/offline-owner-sign.mjs` (bundled via Vite `?raw`, so it is the same
  reviewed source as the repository) and a direct GitHub source link. A user who
  only has the website does not need to find or clone the repository.
- `scripts/offline-owner-sign.mjs` runs on an offline machine, reads the WIF
  without echo (or from a deliberate `BANKSIA_OWNER_WIF`), signs the digest and
  refuses a key outside the packet's prepared authority. It never touches the
  network.
- Pasting the signature back triggers a local verification: the digest is
  recomputed, every signature is recovered to a public key, and the recovered
  keys must belong to the current or an eligible recent owner authority. A
  changed packet, an expired packet, an unrelated signer or too few signatures
  disables broadcast.
- `recover_account` requires two signatures; the panel enforces that locally
  before enabling the broadcast button.
- After broadcast the page reads the transaction back and compares it with the
  prepared operation. A duplicate response is reconciled by transaction id
  instead of blindly retrying.

### Browser notifications

- `SecurityNotificationsCard.vue` is opt-in per account and stores alerts in
  `localStorage` under `banksiaSecurityAlerts`.
- Detection covers a new active recovery request, a changed public authority
  fingerprint and a trusted-baseline mismatch. It compares against the last
  recorded public check, so a reload cannot turn the same state into a new
  alert.
- The in-app list is always written. A browser notification is only delivered
  when permission is granted, the user opted in, and the tab is hidden. A
  visible tab shows the in-app alert instead.
- Checking runs at 2 minutes while visible and 5 minutes while hidden, pauses
  while offline, stops on unmount/logout, and is disabled while signed out. The
  card is only mounted on the recovery page. It has no animation; the page's
  scroll-into-view already respects `prefers-reduced-motion`.
- No private data, key material or background server is involved.

### Printable cards and QR

- `RecoveryCardCard.vue` builds a public card model and a standalone printable
  HTML document with account, trustee, owner/active/posting/memo authorities,
  fingerprint, last owner update and a QR code.
- QR codes use the existing local `uqr` dependency. The trustee request panel
  also renders a QR for the public request link. No payload is sent to a QR
  service and no private key is included.
- Download/print work from the page; the HTML escapes every field.

### Owner templates

- Four templates: single key, 2-of-2, 2-of-3 and key + guardian account.
- Each template explains theft resistance and lockout risk. The builder uses
  the same `validateAuthority` rules as a hand-written authority: threshold
  satisfiable, no duplicates, valid public keys, guardian not the account
  itself, at most 40 members.
- Applying a template places it in the owner handoff but does not prepare or
  broadcast anything by itself.

### Key age

- `keyAgeReport` derives owner/active/posting/memo ages from the public
  authority history and witness signing-key metadata. Missing history is shown
  as unknown, not guessed.
- 365 days marks review, 730 days marks stale. Snooze (30 days), mark reviewed
  and clear are local; dismissing is tied to the authority fingerprint so a
  real change re-opens the reminder.
- No automatic rotation exists.

### Recovery mode

- A `sessionStorage` flag per account, exposed through the hive store.
- A global banner appears in `MainLayout.vue` with a clear exit action.
- While active, queue auto-send and send-all are disabled. A manual send opens
  an explicit confirmation with the operation summary before the wallet is
  asked. `queueAuthorityError` still runs first, so owner-only operations still
  fail closed.
- Identity changes reload or clear the flag; it never carries into another
  account.

### SmartLock review

- The settings SmartLock section lists accounts stored on this device, which
  encrypted permissions exist, whether the in-memory session is unlocked and
  how long it has been idle.
- Lock and remove controls operate on this browser only. The card never renders
  ciphertext or a decrypted key.

### Watchlist authority alerts

- The existing account-watchlist widget records a local snapshot of each watched
  account's public owner/active/posting/memo state.
- The next load reports only permissions that actually changed, with a link to
  the recovery page and an "I reviewed it" acknowledgement. Missing snapshots
  become the baseline rather than a false alert.
- No server, no notifications permission and no private data are required.

## Safety boundaries

- No owner private key is requested, stored, logged or sent to a Banksia server
  by the live app.
- The offline signer runs outside the origin; only a public transaction and
  signatures return.
- Notifications, recovery mode, key-age reminders and watchlist snapshots are
  local-only and scoped to one account.
- Owner-only queue operations still fail closed. Recovery mode does not relax
  authority checks.
- QR payloads are public links, rendered locally.

## Components and services

| Area | Files |
| --- | --- |
| Offline packet/verification | `src/services/offlineOwnerSigner.js`, `src/components/recovery/OfflineSignerPanel.vue`, `scripts/offline-owner-sign.mjs` |
| Broadcast write | `src/services/api.js` (`apiBroadcastTransaction`) |
| Notifications | `src/services/securityNotifications.js`, `src/components/recovery/SecurityNotificationsCard.vue` |
| Printable card/QR | `src/services/recoveryCard.js`, `src/components/recovery/RecoveryCardCard.vue`, `TrusteeRequestPanel.vue` |
| Owner templates | `src/services/ownerTemplates.js`, `src/components/recovery/OwnerTemplateCard.vue`, `src/services/keyTools.js` |
| Key age | `src/services/keyAge.js`, `src/components/recovery/KeyAgeCard.vue` |
| Recovery mode | `src/services/recoveryMode.js`, `src/components/ui/RecoveryModeBanner.vue`, `src/components/queue.vue`, `src/stores/hive/*` |
| SmartLock review | `src/services/smartlockAudit.js`, `src/components/settings/SmartLockDeviceCard.vue`, `src/components/smartlock/store.js` |
| Watchlist alerts | `src/services/watchlistAuthority.js`, `src/components/dashboard/WidgetAccountWatchlist.vue` |
| Page wiring | `src/pages/recovery.vue`, `src/layouts/MainLayout.vue`, `src/components/settings.vue` |
| Docs | `docs/SECURITY.md`, `docs/recovery-testnet-smoke.md` |

## Verification

- `bun run lint` — clean (theme-token check clean; one pre-existing unused
  variable warning in `src/pages/subscribe.vue`, outside this workstream).
- `bun run test` — **317 files / 2,950 tests passed** in the shared worktree,
  including new offline signer, security notification, recovery card, owner
  template, key age, recovery mode, SmartLock audit, watchlist authority and
  queue auto-send coverage.
- `bun run build` — succeeded; build stamp recorded in the final report.
- `bunx playwright test e2e/recovery.spec.js e2e/witness-key.spec.js
  --config=playwright.functional.config.js` — **9/9 passed**, including the
  offline packet, template, recovery-mode, trustee QR and axe at 1440/390.
- `bun run test:e2e` — **192 passed, 1 flaky themes test**; the themes test
  passed on an isolated rerun with no changes and does not touch this
  workstream.
- Axe — recovery at 1440 and 390 (automated in `e2e/a11y.spec.js` and the
  recovery spec), the settings SmartLock popup at 1440 and 390, and the
  watchlist authority alert at 1440 and 390.
- `bun run icons:subset` — run after adding `science`, `snooze`, `task_alt`,
  `notifications_off`, `notifications_paused`, `phonelink_lock` and
  `power_settings_new`.
- Live testnet recovery smoke — **not executed**; see
  `docs/recovery-testnet-smoke.md` for the operator runbook and the recorded
  blocker (no reachable testnet node or funded accounts in this environment).

## Deployment

- Deployed commit `77b980c` with `ROOT="$PWD" ./scripts/deploy.sh` from a clean
  detached worktree at `/tmp/opencode/banksia-deploy-signer`.
- Live build stamp: `20261201T095803Z-77b980c57ce9`
  (`/var/www/banksia.io/version.json` and `sw.js`).
- Backup: `hurgenburgen:~/banksia-backups/banksia.io-20261201T095744Z.tar.gz`.
- The nginx vhost did not change; no new route was added. `check-nginx-host.sh`
  passed against the existing shared vhost during deploy.
- Live smoke: `/recovery` returns 200, `/recovery/@ausbitbank` returns 200 with
  `<meta name="robots" content="noindex, follow">`, and `/settings/recovery`
  returns 301 to `/recovery`. The live recovery page renders all new cards, the
  document is 390px wide at a 390px viewport, and no page errors were seen.

## Remaining

- Run the testnet recovery runbook with funded testnet accounts and record the
  evidence here.
- The offline signer script signs one key per run; a two-signature
  `recover_account` needs a second run or a small local wrapper. This is
  documented and intentional rather than adding multi-WIF handling to one
  script call.
- Key reuse checks remain bounded to the checked public keys and depend on the
  node exposing `account_by_key_api.get_key_references`.
- Browser notifications depend on the browser's Notification API; the in-app
  fallback is the primary signal and remains when permission is denied.
- [`W160`](W160-recovery-console-ia.md) restructures `/recovery` into a
  mode-aware console with Overview, Review, Recover and Harden tabs. The
  security behaviour in this record is unchanged.
