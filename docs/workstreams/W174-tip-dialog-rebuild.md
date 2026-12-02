# W174 — Tip dialog rebuild

Date: 2026-12-02
Status: implemented and verified locally

## Scope

The tip flow previously expanded an inline sidebar list of destinations. This
workstream replaces it with a focused modal that completes a tip without
leaving the post or profile:

1. **Recipient and rails.** The dialog shows the recipient identity and lets the
   sender choose HBD, HIVE or Lightning, with presets, custom amounts, the
   available balance and a Max action.
2. **Memo and encryption.** A note field carries an optional memo, including the
   existing SmartLock/Keychain memo-encryption path, and post tips get a
   post-aware default memo.
3. **Inline Lightning invoices.** The Lightning receive UI moved into a reusable
   `LightningReceiveForm` component. The tip dialog can create an invoice
   inline; the existing receive dialog and Zap surfaces keep working.
4. **Profile crypto addresses.** Existing profile crypto addresses are
   preserved as destination choices rather than being replaced by the rebuild.
5. **Queued state.** A successful tip shows that the action is queued for
   signing instead of implying it was broadcast directly.

No transfer, invoice, signing or queue authority changed. The dialog only
assembles and queues the same operations the previous surfaces used.

## Components

| Area | Files |
| --- | --- |
| Tip modal and post/profile entry points | `src/components/tipDialog.vue`, `src/components/tipButton.vue`, `src/pages/post.vue`, `src/pages/tip.vue` |
| Reusable Lightning receive form | `src/components/lightning/LightningReceiveForm.vue`, `src/components/lightning/LightningReceiveDialog.vue` |
| Zap entry point | `src/components/lightning/SatsZapButton.vue` |
| Tests | `e2e/tip.spec.js` |

## Verification

- `bun run lint` — clean.
- `bun run test:unit` — **329 files / 3,095 tests** passing.
- `bun run build` — succeeded.
- `e2e/tip.spec.js` — direct HBD tip with a memo queues without expanding the
  sidebar; the dialog is axe-clean at desktop and mobile widths.
- Full functional Playwright suite — 218/219 passing; the single
  `themes.spec.js` failure was a live Hive API returning HTML instead of JSON
  and passed on an isolated re-run.
- Deployed on 2026-12-02 at `20261202T131025Z-32c035e233e9`.

## Follow-up — post sidebar

The post **Actions** card no longer shows a separate **Zap** button: Lightning is
already a rail inside the tip modal, so the second entry point was redundant.
The tip button now centres its icon, label and HBD/HIVE/Lightning rail icons as
one group instead of pinning the rails to the right edge with
`margin-left:auto`, which left the label stranded on the left.

`e2e/pos.spec.js` now covers the post tip Lightning rail instead of the removed
Zap button. `e2e/pos.spec.js` and `e2e/tip.spec.js` pass, and the post page is
still axe-clean. Deployed on 2026-12-02 at `20261202T132130Z-2fd9a05e5d26`.
