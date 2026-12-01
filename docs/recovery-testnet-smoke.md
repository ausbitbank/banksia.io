# Account recovery — operator testnet smoke

This is the release checklist for the owner-recovery path on a Hive testnet. It
is an operator run, not an automated test: it needs a funded testnet account, a
trustee account, owner keys and a live node. Unit coverage for the packet,
signature recovery, authority matching and owner builders lives in
`tests/unit/recoveryOperations.spec.js`, `tests/unit/offline-owner-signer.spec.js`,
`tests/unit/ownerOperationVerification.spec.js` and
`tests/unit/offline-owner-signer.spec.js`.

Do not describe the recovery flow as live-tested until this checklist has been
run and its evidence recorded in
[`docs/workstreams/W152-account-recovery-hardening.md`](workstreams/W152-account-recovery-hardening.md).

## Preconditions

- A Hive testnet JSON-RPC node supplied by the operator. The public
  `testnet.hive.blog` hosts used in older guides did not resolve on 2026-12-01;
  do not assume any public testnet endpoint is alive.
- Testnet accounts:
  - `alice-test` — the account to recover. Keep its **current owner key** and a
    **previous owner key** (created by a recent owner change) on the offline
    machine.
  - `trusted-test` — the recovery account (trustee) with its active key.
  - `guardian-test` — optional, only for the guardian owner template.
- Enough testnet RC for one `request_account_recovery`, one `recover_account`
  and one follow-up `account_update`.
- The testnet chain id from the node's `condenser_api.get_version`.
- Record: build stamp, node URL, chain id, browser, operator, date.

## Run

### 1. Confirm the node and chain

```bash
curl -sS -X POST "$TESTNET_NODE" -H 'content-type: application/json' \
  --data '{"jsonrpc":"2.0","id":1,"method":"condenser_api.get_version","params":[]}'
```

Record `result.chain_id`. It must not be the mainnet id
`beeab0de00000000000000000000000000000000000000000000000000000000`.

### 2. Create the 30-day previous-owner window

1. Sign one `account_update` for `alice-test` with the **old owner key** that
   keeps the current active/posting/memo state and replaces only the owner
   authority with the new owner key.
2. Broadcast it and confirm `condenser_api.get_owner_history alice-test`
   returns the old owner authority with a `last_valid_time`.
3. Confirm `last_owner_update` moved and the recovery window is open in
   `/recovery/@alice-test`.

If this step is skipped, `recover_account` cannot supply a recent owner
authority and the smoke will fail for the wrong reason.

### 3. File the recovery request through Banksia

1. Open `/recovery/@alice-test` and sign in as `trusted-test` (active authority).
2. In **Ask your trustee to file a request**, place the new owner public
   authority and create the public link.
3. Verify the comparison code out of band if two operators are involved.
4. File `request_account_recovery` and approve the wallet request. Confirm the
   operation payload has `recovery_account: trusted-test`,
   `account_to_recover: alice-test` and the intended public owner authority.
5. Confirm `condenser_api.get_recovery_request alice-test` returns the request
   and that the recovery page shows it as active.

### 4. Complete recovery with the offline signer

1. On `/recovery/@alice-test`, open **Prepare an owner operation** and choose
   **Complete recovery**. Use the new owner authority and the recent owner
   authority from step 2.
2. Press **Prepare offline packet**. Record the digest and expiry.
3. Move the downloaded packet to the offline machine. Download the signer
   script from the same panel (or from
   `scripts/offline-owner-sign.mjs`), install Node 20+ and `hive-tx`, then run:

   ```bash
   node offline-owner-sign.mjs alice-test-owner-signing-packet.json signed.json
   ```

   Sign once with the **new owner key** and repeat the packet/signature step for
   the **previous owner key**, or extend the offline script for two signatures
   in a single run. The chain requires both authorities.
4. Paste the signed transaction JSON back into the offline signer panel. Press
   **Verify signatures** and confirm both recovered public keys are listed and
   the prepared authority is matched.
5. Broadcast. Confirm the transaction id on the testnet explorer and that
   `verifyOperationInTransaction` reports the prepared `recover_account` (the
   page opens the transaction link).

### 5. Reset the rest of the key set

1. Immediately prepare a **Full key reset** with the new owner, active, posting
   and memo keys.
2. Repeat the offline signing and verification flow.
3. Confirm the owner history, active/posting/memo authorities and the recovery
   window on `/recovery/@alice-test`.
4. Confirm `get_recovery_request` is empty and the account no longer shows the
   old owner authority as eligible.

## Pass criteria

- `request_account_recovery` is signed by the trustee's **active** key.
- `recover_account` contains both the new and recent owner authorities and needs
  two owner signatures.
- Banksia refuses a signed transaction whose digest changed after export, whose
  signature does not recover to an expected owner key, or whose expiry passed.
- The owner, active, posting and memo authorities match the prepared operation
  after broadcast.
- No owner WIF is entered into the live Banksia origin, any URL, analytics,
  localStorage or a Banksia server.

## Failure handling

- If the digest does not recompute, the packet was edited; discard it and
  prepare a new one.
- If a signature recovers to an unexpected key, stop. Do not broadcast. Check
  that the offline machine used the intended owner key and that the packet is
  the one you exported.
- If the packet expires, prepare a new packet; do not reuse signatures. Hive
  transactions expire.
- If `recover_account` is rejected for a missing recent owner authority, the
  30-day window closed or step 2 did not create a usable previous authority.
  The chain cannot complete recovery from that state.
- If the transaction is accepted but the page cannot read it back, check the
  node and explorer before retrying. A duplicate signed transaction is not a
  reason to sign a second one blindly.

## Current blocker (2026-12-01)

This run has **not** been performed. The current environment has no reachable
Hive testnet node (`testnet.hive.blog`, `api.testnet.hive.blog`,
`testnet-api.hive.blog` and `api.hive-testnet.hive.blog` did not resolve), no
funded testnet accounts and no testnet keys. The packet, digest, signature
recovery, owner-authority matching, expiry and broadcast-verification behaviour
is covered by unit tests, but the end-to-end chain flow remains an operator run.
The next operator with testnet access must record the node, chain id, build stamp
and evidence here before calling the recovery path live-tested.
