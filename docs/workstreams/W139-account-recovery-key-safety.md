# W139 — Account recovery and key safety

Date: 2026-12-01
Status: implemented and verified locally

## Scope

Add a public, local-first recovery console at `/recovery` that explains what
Hive recovery can and cannot do, detects recent authority changes, prepares
owner operations without asking for an owner key, coordinates a trustee request,
and adds a fresh witness signing-keypair generator.

The work also fixes the queue's authority classifier. `recover_account`,
`change_recovery_account` and `decline_voting_rights` are owner-only, and an
`account_update`/`account_update2` carrying an `owner` field is owner-only. The
queue now fails closed for those operations instead of mislabelling them as
active.

## Behaviour

1. **Recovery audit** — `/recovery`, `/recovery/@account` and
   `/settings/recovery`. The page reads the current account, owner history,
   recovery request, pending recovery-account change, filtered account history,
   key references, witness state, open recurring transfers, open orders, savings
   withdrawals and a local public authority fingerprint.
2. **Authority timeline** — recent `account_update`, `account_update2`,
   `request_account_recovery`, `recover_account`, `change_recovery_account`,
   `account_created`, `witness_update` and voting-rights operations with the
   affected permissions, tx links and clear details.
3. **Recovery window** — previous owner authorities from
   `condenser_api.get_owner_history`, their `last_valid_time`, the 30-day Hive
   window, and an honest warning when a recent owner change has no eligible
   previous authority. Losing every owner key is explicitly described as not
   recoverable through the chain.
4. **Signals** — recent owner changes, active recovery requests, pending
   recovery-account changes, missing/inactive/self recovery accounts, baseline
   mismatches, shared keys, owner/active account authorities, open power-down,
   recurring transfers, orders, savings withdrawals, voting proxies, witness
   signing problems and curated warning-list matches. Findings are descriptive,
   never proof of compromise.
5. **Trustee handoff** — a public-key-only recovery packet and public link. The
   page derives a short comparison code and can attach a recoverable owner-key
   signature over the packet. The trustee verifies that proof against the
   current or a recent previous owner authority before filing. Invalid proofs
   disable filing; a missing proof remains an explicit warning rather than a
   false claim. The page queues `request_account_recovery` with the trustee's
   active key when the signed-in account is the listed recovery account, and
   can cancel an existing request with a zero-threshold owner authority.
6. **Owner handoff** — builders for owner replacement, full key reset,
   recovery-account change and `recover_account`. The page validates
   satisfiable thresholds, duplicates, account names, self-delegation and
   required memo key, shows the authority diff, exports public JSON, and can
   verify a pasted transaction id against the prepared operation after external
   signing. It does **not** request an owner private key or add an owner signing
   path.
7. **Panic actions** — queue active-authority cancellations for power-down,
   recurring transfers, open orders, savings withdrawals and a voting proxy.
8. **Trusted baseline** — a local SHA-256 fingerprint of the public
   owner/active/posting/memo state. Marking current authorities as trusted is a
   local public action; a mismatch is surfaced as a critical signal.
9. **Key tools** — generate an independent owner keypair or a password-derived
   full key set locally, show public keys, reveal private keys only on request,
   require confirmation before use, download a backup, and import
   active/posting/memo keys to Hive Keychain. No generated private key is
   stored.
10. **Owner-key recovery drill** — the page builds a short public challenge,
    lets the user sign it with a current or eligible previous owner authority in
    a tool they trust, and verifies the recoverable signature locally. It records
    the proven public key separately from the authority baseline. No private key
    is requested or transmitted.
11. **Account-menu visibility** — opening the account menu checks for an active
    recovery request and shows an orange warning tile, a badge on the account
    avatar and a `Recovery check` link. The menu fails quiet if the check cannot
    be read.
12. **Witness signing keypair** — `/witness` now opens a dialog that generates a
    fresh random secp256k1 pair with hive-tx, verifies the public key, warns on
    the null key or account-key reuse, and fills the form only after the user
    confirms the private key is saved. The WIF is never stored.

## Safety boundaries

- The page never asks for an owner private key.
- Owner operations are public packets for Keychain's Change Keys tool,
  `@hive.recovery`, `cli_wallet`, beem or another reviewed owner-capable tool.
- Recovery request links contain only public data.
- Local storage holds public fingerprints, known change tx ids and an optional
  owner-verification timestamp. It never holds key material.
- The queue rejects owner operations and does not downgrade them to active.
- A missing or failed check is shown as "could not check", not as "clear".

## Components and services

| Area | Files |
| --- | --- |
| Recovery model | `src/services/accountRecovery.js` |
| Owner builders | `src/services/recoveryOperations.js` |
| Broadcast verification | `src/services/ownerOperationVerification.js` |
| Public packet/link | `src/services/recoveryPacket.js` |
| Fingerprint | `src/services/authorityFingerprint.js` |
| Local baseline | `src/services/recoveryBaseline.js` |
| Owner drill | `src/services/recoveryDrill.js`, `src/components/recovery/RecoveryDrillCard.vue` |
| Trustee proof | `src/services/recoveryPacketProof.js` |
| Warning lists | `src/services/accountSafety.js`, `src/services/moderationData.js` |
| Account menu | `src/components/userLogin.vue` |
| Key generation | `src/services/keyTools.js`, `src/services/hiveTx.js` |
| Page | `src/pages/recovery.vue` |
| Recovery cards | `src/components/recovery/` |
| Witness dialog | `src/components/witness/WitnessSigningKeyDialog.vue` |
| Queue fix | `src/services/queueAuthority.js` |
| Read wrappers | `src/services/api.js` |
| Routes/navigation | `src/router/routes.js`, `src/components/CommandPalette.vue`, `src/components/settings.vue`, `src/components/accountAuthorities.vue` |

## Authority and privacy

- All reads are public Hive JSON-RPC.
- Owner operation packets contain public keys and the intended operation only.
- Trustee filing uses the normal active-authority queue and explicit wallet
  approval.
- The recovery request link is public-key-only and can be shared privately with
  the trustee. It is not a secret and cannot complete recovery without the
  matching private owner keys.
- No key material is written to localStorage, sessionStorage, analytics, logs or
  a Banksia server.

## Verification

- `bun run lint` — clean, including the theme-token check.
- `bun run test` — **305 files / 2,884 tests passed**, including the new
  recovery model, owner builders, packet round-trip, baseline storage, key
  tools, fingerprint, queue authority and page-action suites.
- `bun run build` — succeeded. The recovery route is a lazy chunk.
- `bunx playwright test e2e/recovery.spec.js e2e/witness-key.spec.js` —
  **4/4 passed**, including axe on the recovery audit at desktop width.
- Live edge smoke: `/recovery`, `/recovery/@account` and `/recovery/request`
  return HTTP 200 with `noindex`; `/settings/recovery` returns a 301 to
  `/recovery`. The vhost and prerender route list now cover these paths.
- `bun run test:e2e` — **186/187 passed**; the unrelated SmartLock memo test
  failed while the live wallet balance was still loading, then passed on an
  isolated rerun. The recovery and witness-key specs passed in the full run.
- `bun run perf:check` — ran; it reports existing budget overruns on the
  Browse, Block, Market, Compose and Search routes in the shared worktree. Those
  routes are outside this workstream, and `/recovery` is not in the measured
  route list.
- A live testnet recovery request/recover-account smoke remains an operator run.

## Remaining

- The optional offline owner signer and the other follow-ups are implemented in
  [`W152-account-recovery-hardening.md`](W152-account-recovery-hardening.md).
- Key reuse checks are bounded to the checked public keys and depend on the
  node exposing `account_by_key_api.get_key_references`.
- A live testnet recovery smoke remains an operator run; the runbook is
  [`docs/recovery-testnet-smoke.md`](../recovery-testnet-smoke.md).
