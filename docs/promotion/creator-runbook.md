# Banksia Vault creator runbook

Date: 2026-11-29
Status: launch support document for the public beta
Audience: blog owners selling a membership with Banksia Vault

This is the operational guide: first-run setup, the routine that keeps members
happy, and what to do when a reader is stuck. It describes what is actually
shipped, including the beta limits. For the protocol and key model, follow the
links at the end.

## How Vault behaves

Vault is non-custodial. Readers pay your Hive account directly in HBD, and their
browser decrypts the post with a key your dashboard grants them. Banksia holds
no money, no plaintext and no private keys.

| Fact | What it means for you |
| --- | --- |
| One plan per blog, text and links only | No tiers, trials, gifts, coupons, annual or lifetime plans. Images keep public URLs. |
| 0% platform fee | You receive the HBD transfer. You pay normal Hive transaction costs. |
| Access is creator-issued | A payment does not unlock anything by itself. You (or auto-issue, or a relay) publish the grant. |
| Your vault is local | It lives encrypted in the browser on the device where you created it. Clearing site data can lose it. |
| Key rotation is manual | Nothing rotates on a schedule. You press **Rotate period**. |
| Revocation is forward-only | Rotating protects future posts. Anything already decrypted can be copied, and old ciphertext stays readable to anyone who kept the old key. |
| Custom domains are read-only | Premium reads happen on `banksia.io`. A custom domain sends readers there. |

The single most important support fact:

> **A reader can pay while you are offline and will wait.** They are only
> unlocked after you issue access, or after auto-issue runs while your dashboard
> tab is open with the vault unlocked, or after a relay publishes for you.

## Before your first member

- A Hive account that owns the blog, with enough Resource Credits to publish a
  product post, a container reply, premium posts and bulletins.
- A price in HBD. Pick something small for the first test.
- A password manager entry for the vault passphrase. Do not reuse a Hive key.
- Somewhere to keep the encrypted vault export (cloud drive, encrypted disk).
- A second Hive account with a little HBD, for the paid test.

## First-run setup

You need to be signed in as the blog owner. Everything below is a posting-key
action, approved in your signing queue (Keychain, HiveAuth or SmartLock).

### 1. Turn on memberships

1. Open `/settings/blog`.
2. Find the **Membership (Banksia Vault)** card and complete **1. Your offer**:
   - **Price** in HBD.
   - **Membership name** (up to 80 characters).
   - **What members get** (up to 600 characters).
   - **Benefits**, one per line, up to six. These also appear on the paywall.
3. Complete **2. Protect your content** with a **Vault passphrase** and
   **Confirm passphrase**. Read the warning: without the passphrase and the
   backup file, you cannot read your own members-only posts again.
4. Click **Turn on memberships** and approve the queued operations.

This one action creates the encrypted vault, publishes the membership product
and publishes the hidden grant container. The product is the payment source of
truth; the price shown anywhere else is display copy.

### 2. Publish a members-only post

1. Write the post normally. Keep the opening as a public teaser.
2. Turn on the members-only toggle in the composer.
3. Put the cursor where the free part ends and choose **Lock from here**, or
   lock the whole post.
4. Unlock the vault in the composer if prompted.
5. Use the reader preview to check the teaser, then publish.

The locked text is encrypted in your browser before publishing. Images and
video links inside the locked part are not encrypted; leave them out.

### 3. Collect your share links

Open the dashboard at `/settings/blog/vault`. The **Share your membership**
card gives you:

- **Copy page link** — your membership/product page, `@you/membership`.
- **Copy subscribe link** — `/subscribe?blog=you&product=you/membership`, which
  goes straight to the payment page.
- **Open page** — the same membership page.

Both links collect the payment and show the plan. They are safe to post
publicly.

### 4. Run one paid test

Use a second Hive account and the smallest sensible price.

1. Reader opens the share link, signs in, approves the HBD payment.
2. You open the dashboard; the new row appears with **Pending** or a pending
   banner.
3. Click **Give access now**, or **Issue grants** under **Bulletins**, and
   approve the bulletin in your signing queue.
4. The reader returns to the post and unlocks. Reload to confirm it persists.
5. Reader opens `/subscriptions`, checks **Access until**, and cancels if you
   want to test cancellation. Access should continue to the stated date.

Record the payment transaction id and the post URL. If the test fails, do not
announce yet; use the escalation checklist below.

## The surfaces you will use

| Surface | What it is for |
| --- | --- |
| `/settings/blog` | Turn memberships on or off, edit price and copy, open the dashboard, import a vault backup under **Advanced settings**. |
| `/settings/blog/vault` | Creator dashboard: members, grants, share links, revenue, rotation, backup, optional relay. Add `?account=<blog>` to view another blog read-only. |
| `/subscribe?blog=<blog>&product=<blog>/membership` | The payment page readers use. |
| `/@<blog>/membership` | Your public membership page. |
| `/subscriptions` | Reader side: plans, next payment, **Cancel**, **Use this device**, **Restore access**, **Devices and recovery**. |
| `/tx/<txid>` | Transaction view for a payment or grant. |

## Daily and weekly routine

### Daily (about 5 minutes)

| Check | Where | Action |
| --- | --- | --- |
| New payments | Dashboard banner: "N new members need access" | Click **Give access now**, approve the signing queue. |
| Renewals in the next 24 hours | **Subscribers** table, **Grant** column | Click **Re-issue** on the row, then **Issue grants**. |
| Renewals due in 7 days | **Overview** → **Renewals due in 7 days** | Nothing yet; it is a heads-up. A lapsed recurring payment needs the reader to update it. |
| Failed or expired | **Overview** → **Failed / expired** | Decide whether to chase the reader or let it lapse. |
| Signing queue | Clock icon in the top bar | Approve anything still queued. An unapproved bulletin means nobody gets access. |

### Weekly (about 15 minutes)

1. Open **Revenue** and download the payments CSV for your records.
2. Skim the **Subscribers** table for accounts you do not recognise. The
   watermark on unlocked posts shows the licensed account.
3. Confirm your latest encrypted vault export still exists and you know the
   passphrase.
4. Read reader replies, and send the short replies from
   [`support-replies.md`](support-replies.md) where they fit.
5. Check that your premium posts still show a public teaser.

### At the start of each period

The period is the `YYYY-MM` label used for content keys. Rotation is manual.

1. **Back up first.** Dashboard → **Advanced tools** → **Keys** → **Backup** →
   **Export encrypted vault**. Store the file somewhere safe. This is the only
   way to recover on a new device.
2. **Rotate.** Same card → **Rotate period**. Enter the passphrase to save the
   rotated vault and click **Rotate period**. The dashboard confirms the new
   ring period and reminds you to export and issue.
3. **Export again** so the backup matches the rotated vault.
4. **Issue grants** under **Bulletins** so active members receive the new ring
   key. Until you do, their old grant keeps working only until its expiry.
5. Publish this period's posts. They use the new content key.

If you skip rotation, nothing breaks immediately: members keep reading with the
existing key. You lose the forward protection that rotation gives you.

## Automatic access issuing (auto-issue)

Auto-issue is a convenience, not a service. It is a loop inside the dashboard
page.

| Requirement | Detail |
| --- | --- |
| Dashboard tab open | Closing the tab stops issuing. Background tabs are throttled by the browser, so checks may be slower than the chosen batch window. |
| Vault unlocked | **Unlock the vault** in the same dashboard session. A reload locks it again. |
| Signed in as the owner | A read-only dashboard cannot issue. |
| Toggle on | **Give access automatically** → **Give access while this tab is open**. The setting is remembered per account. |
| Signing approval | Keychain may still ask you to approve each bulletin. SmartLock can sign silently while unlocked. |

It polls for verified payments (30 seconds by default, slower when
backgrounded) and queues a bulletin for pending readers. A queued, unsent
bulletin suppresses duplicates. Manual **Give access now** and **Issue grants**
always remain available.

Auto-issue is not a replacement for checking in. If you close the laptop, new
readers wait.

### Relay (advanced, optional)

The relay is for creators who cannot keep a dashboard tab open. It posts signed
grants from its own dedicated Hive account while your dashboard is offline. It
never receives your posting or active key and cannot move funds.

Find it under **Advanced tools** → **Relay (optional)**. You authorise a relay
account, then export an encrypted relay bundle for the operator. The bundle
contains this period's keyring and ring key: anyone with the file and its
passphrase can read your archive and issue free grants. Treat it as a
creator-level secret.

Self-host with the open-source relay:
<https://github.com/ausbitbank/banksia-vault-relay>. The dashboard generates the
exact `init` / `doctor` / `run` commands after you export a bundle. A managed
host can use the same certificate and bundle flow; the hosting design is in
[`docs/integrations/vault-relay-hosting.md`](../integrations/vault-relay-hosting.md).

You do not need a relay to launch. Readers work without one; they just wait for
you. Revoking the certificate returns you to the normal paywall.

## Troubleshooting

Quick triage:

| Symptom | Most likely cause | First thing to check |
| --- | --- | --- |
| Paid, still locked | Grant not issued yet | Does the dashboard show a pending row? |
| Grant issued, still locked | Reader is on another device, account or origin | Which account and device paid? Are they on `banksia.io`, not a custom domain? |
| **Expired** on the paywall | Grant expiry passed | Did the renewal payment arrive, and did you issue after it? |
| **Payment received — unlocking…** that never finishes | Payment seen, no bulletin entry yet | Issue grants, then have the reader press **Check again**. |
| Payment is missing from the dashboard | Wrong amount, wrong currency, wrong recipient or bad memo | Compare the transaction with the product. |
| Reader cannot find their plan | Signed in as a different Hive account than the payer | Reader keys are per blog and per Hive account. |

### Reader paid but cannot unlock

Work through this order:

1. **Find the payment.** Ask for the transaction id. Open `/tx/<txid>`.
   Confirm the recipient is your blog account, the amount and currency match the
   product, and the memo is a Banksia memo.
2. **Check the dashboard.** If there is no row, the payment did not verify. The
   usual reasons are a different amount, HIVE instead of HBD, a payment to
   another account, or a memo that was edited. A wrong-amount payment is not
   shown and cannot be granted; refund it manually.
3. **Check for a pending grant.** If the row exists, click **Give access now**
   or select the row and **Issue grants**. Approve the signing queue.
4. **Check the reader's state.** The reader should reload the post. If it says
   **Payment received — unlocking…**, ask them to press **Check again** after a
   minute. If it says **This reader key cannot unlock this post**, they are on
   the wrong device or account: see below.
5. **Check the origin.** Premium reads only work on `banksia.io`. If they are on
   a custom domain or a blog subdomain, the paywall links them to the apex.

### Reader is on the wrong device

A reader key belongs to one browser origin, one blog and one Hive account.
Signing in on a phone does not move it. Changing the Hive posting, active or
memo keys is not the cause: the reader key is separate and is not rotated by an
`account_update`.

Options, in order of preference:

1. Reader signs in as the paying account and uses **Use this device** on the
   paywall, or **Use this device** on `/subscriptions`. This registers the new
   device's public key. Then you issue grants so the new key is wrapped.
2. Reader imports their encrypted recovery file on the new device:
   `/subscriptions` → **Devices and recovery** → **Import recovery**.
3. Reader pays again with the new device. It works, but they have paid twice;
   offer a refund for the duplicate if that was not intended.

### Grant expired

The grant expiry is set when it is issued: one recurrence plus 24 hours of grace
for a recurring payment, or 31 days for a one-time payment.

- If the renewal payment exists, issue grants. The new expiry follows the newer
  payment.
- If the recurring payment was cancelled or failed, the reader must renew from
  the subscribe link or `/subscriptions`. Access resumes when you issue.
- A reader who cancelled keeps access until **Access until** on
  `/subscriptions`. Do not promise it will end sooner.

### Lost vault (new device, cleared browser, stolen laptop)

The vault is encrypted with your passphrase and stored locally. The chain has
only ciphertext and sealed keyrings.

| You have | What to do |
| --- | --- |
| The encrypted export and its passphrase | `/settings/blog` → **Advanced settings** → **Vault backup** → **Import vault**, or the dashboard's **Advanced tools** → **Keys** → **Backup** → **Import vault**. Then issue grants. |
| The old device, still working | Export a fresh backup immediately. |
| Neither | The content keys are gone. You cannot decrypt or re-issue the old archive. |

In the last case, be plain with members: posts encrypted with the lost vault
cannot be recovered by anyone. You can start a new vault and publish new posts,
but treat the old archive as lost. Do not describe it as a temporary outage.

### Lost reader key

The reader's private key stays on their device. If it is gone:

- **Recovery file available:** `/subscriptions` → **Import recovery**.
- **No recovery file:** they use **Use this device** on the new device so you can
  grant the new key, or they subscribe again. There is no server-side copy to
  restore from.

Never ask a reader to send you a private key or recovery file. You do not need
it, and possessing it would let you read as them.

### Payment pending

Hive payments are fast, but three things can delay what you see:

1. The reader has not approved the operation in their wallet or signing queue.
   The subscribe page keeps checking while it stays open (quickly at first,
   then with backoff) and forwards back to the post when the grant arrives.
2. The payment is on chain but your dashboard has not refreshed. Use
   **Refresh**.
3. The payment is on chain but you have not issued. This is the normal case
   while you are offline.

Tell the reader their payment is safe and their access is waiting on the
creator, not on the money.

### Wrong price

- **New price:** change it in `/settings/blog` and click **Save offer & update
  membership**. New subscriptions use the new price.
- **Existing recurring payments keep the old amount.** The reader must cancel
  and subscribe again to pay the new price. Do not promise an automatic
  increase.
- **Underpayment:** the payment will not verify, so it will not appear as a
  member. Refund it and ask the reader to use the current link.
- **Overpayment:** the payment may fail verification because the amount must
  match. Refund the difference or the whole amount manually and explain.

### Cancel

The reader cancels from `/subscriptions` with **Cancel**, approving a
zero-amount recurring transfer. Access continues until the grant expiry shown as
**Access until**.

You can help by copying the row's **Copy cancel link**, which opens
`/subscriptions?account=<reader>`. The reader still has to approve the
cancellation; you cannot cancel their transfer for them. One-time payments have
nothing to cancel.

### Refund

Refunds are ordinary HBD transfers from your account back to the reader. Banksia
has no escrow, no balance and no refund button, and Hive transfers are
irreversible.

Use [`refund-policy-template.md`](refund-policy-template.md). Practical rules:

- Confirm the txid and the payer account before sending.
- Send to the account that paid, with a memo such as `Vault refund <txid>`.
- A refund does not automatically remove access. If you also want access to end,
  stop issuing and let the grant expire, or ask the reader to cancel.
- Record the refund txid next to the original payment.

### Suspected key leak or sharing

The watermark on an unlocked post shows the licensed account. If a member is
redistributing text or a key:

1. **Rotate the period now** (**Keys** → **Rotate period**) and export a new
   backup. This changes the key for future posts.
2. If the leak is a registered device key, ask the member to remove it:
   `/subscriptions` → **Devices and recovery** → **Remove from account** (and
   **Forget on this device**). You can also stop wrapping it by omitting it, but
   the dashboard's bulletin is cumulative over active subscribers, so the
   reliable path is the reader removing the key.
3. Issue grants for the new period. The dashboard wraps every active subscriber,
   so the reader removing the key in step 2 is what actually drops it; you
   cannot select a subset to exclude.
4. Publish new content under the new key.

Be honest about the limit: rotation does not recall old posts. Anyone who kept
the old key can still read what they already had. There is no bulk re-encryption
tool in this beta. A serious leak means republishing the affected material or
accepting that it is public.

## Escalation checklist

Escalate only after the basics below, and include the collected details.

Before escalating:

- [ ] Confirmed the payment on chain: recipient, amount, currency, memo, txid.
- [ ] Confirmed the reader is signed in as the paying Hive account.
- [ ] Confirmed the reader is on `banksia.io`, not a custom domain.
- [ ] Confirmed the dashboard row exists and its **Grant** state.
- [ ] Tried **Give access now** / **Issue grants** and approved the queue.
- [ ] Tried a hard reload of the post and **Check again**.
- [ ] Tried a different browser or a private window on the same device.

Collect from the reader:

| Item | Why |
| --- | --- |
| Hive account that paid | Grants are account-bound. |
| Payment transaction id | Locates the payment and the memo. |
| Date and time with timezone | Matches the payment window. |
| Post URL | Identifies the blog, post and `kid`. |
| Device and browser | Reader keys are per device and origin. |
| The exact on-screen message | The error states are intentionally distinct. |
| Whether a recovery file exists | Determines the recovery path. |
| A screenshot of the paywall | Shows the state without exposing keys. |

Collect from your side:

- Blog account and current period (`YYYY-MM`).
- Dashboard **Grant** state for that reader, and the last bulletin sequence.
- Whether auto-issue was on, and whether the tab stayed open and unlocked.
- The last payment and last grant txids.

Choose a support channel before launch (your blog contact page, a public post,
or a dedicated email) and send these there. Do not send passphrases, private
keys, recovery files or vault exports.

For Banksia platform issues rather than reader access, ask in the official
Banksia Discord: <https://discord.gg/wBVFKaGEuk>.

## Support boundaries and safety

- Never ask for a Hive private key, active key, vault passphrase, reader private
  key or recovery file. Support never needs them.
- Never accept payment outside the published subscribe flow "to speed things up".
- Do not promise instant access. The honest line is: "Access is issued by the
  creator; you will be unlocked as soon as it is issued."
- Do not promise DRM or that content cannot be copied.
- Do not promise encrypted images or video.
- Do not promise that a custom domain will unlock premium posts.
- Keep refunds and access decisions consistent. Write the policy down once and
  follow it.

## References

- Launch copy and public limits: [`vault-launch.md`](vault-launch.md)
- Protocol, schemas and error states:
  [`../integrations/vault-protocol.md`](../integrations/vault-protocol.md)
- Security model and threat table: [`../SECURITY.md`](../SECURITY.md)
- Device authorization:
  [`../integrations/vault-device-authorization.md`](../integrations/vault-device-authorization.md)
- Optional relay: [`../integrations/vault-relay.md`](../integrations/vault-relay.md)
- Public UX and remaining limits:
  [`../workstreams/W126-vault-public-ux.md`](../workstreams/W126-vault-public-ux.md)
- Original implementation record:
  [`../workstreams/W89-premium-memberships.md`](../workstreams/W89-premium-memberships.md)
