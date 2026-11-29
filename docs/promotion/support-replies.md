# Banksia Vault support replies

Date: 2026-11-29
Audience: creators answering reader messages

Short, friendly, copy-paste replies for the cases that come up most. Replace the
`[bracketed]` parts. Send from the support channel you publish for your blog; there is no Banksia
help desk in the middle.

Read [`creator-runbook.md`](creator-runbook.md) before using these. The runbook
has the diagnosis; this file has the wording.

## Before you send

- **Never ask for** a Hive private key, active key, vault passphrase, reader
  private key or recovery file. You do not need any of them.
- **Do not promise instant access.** You issue access, so the honest promise is
  "as soon as I issue it".
- **Ask for the transaction id early.** It turns a vague report into a fix.
- **One issue per reply.** If two things are wrong, fix the first, then send the
  next reply.
- Keep the tone warm. Most readers are confused, not hostile.

| If the reader says… | Use reply |
| --- | --- |
| "I paid, nothing happened" | 1 or 2 |
| "It says unlocking but never opens" | 2 |
| "It worked before, now it's locked" | 3 |
| "How do I stop paying?" | 4 |
| "I have a new phone/laptop" | 5 |
| "I lost my key / cleared my browser" | 6 |
| "I want my money back" | 7 |
| "Are you there? It's been hours" | 8 |
| "Someone shared your post" | 9 |
| "I paid but it's not in my subscriptions" | 10 |

---

## 1. Payment seen, access pending

Use when the payment is verified and you still have to issue the grant.

```text
Hi [name],

Thanks for joining — I can see your payment of [amount] HBD, so the money side
is fine.

Your access is waiting on me to issue it, not on the payment. I'm doing that
now, and it should reach your account shortly. When it does, reload the post and
it will unlock. If a "Check again" button appears, press it once.

You don't need to pay again. If anything is unclear, just reply here.

— [creator]
```

## 2. Access granted but still locked

Use when you have issued and the reader is still on the paywall.

```text
Hi [name],

I've issued your access, so let's get your browser to pick it up.

Please try, in this order:
1. Reload the post once.
2. If a "Check again" button is shown, press it.
3. Make sure you're signed in as @[payer account] — the account that paid.
4. Make sure you're on banksia.io. A custom domain or blog subdomain sends
   premium reads to banksia.io and won't unlock by itself.

If it still doesn't open, send me the exact message on the paywall and the
device/browser you're using. I'll check the grant on my side.

— [creator]
```

## 3. Renewal

Use when the grant expired or the reader asks how to continue.

```text
Hi [name],

Your last period has ended, which is why the post is locked again.

To continue, open [subscribe link] and pay for the next period with the same
Hive account. I'll issue the new access as soon as I see it.

If you still have an active recurring payment, check /subscriptions first — it
may show the next payment date already. If you cancelled earlier, subscribing
again is the right step.

— [creator]
```

## 4. Cancel

Use when the reader wants to stop paying.

```text
Hi [name],

You can cancel yourself in a couple of clicks:

1. Open /subscriptions while signed in as @[account].
2. Find the [blog] membership and press "Cancel".
3. Approve the cancellation in your Hive wallet.

That stops future payments. Your access continues until [access-until date], so
you can keep reading until then. Nothing else is needed from you.

If you don't see a Cancel button, send me a screenshot of the plan card and I'll
take a look.

— [creator]
```

## 5. New device

Use when the reader changed phone, laptop or browser.

```text
Hi [name],

Your membership is fine — the key that unlocks posts lives on the device you
subscribed with, so a new device needs its own key.

On the new device:
1. Sign in as @[payer account].
2. Open the locked post and press "Use this device" (or open /subscriptions and
   use "Use this device" there).
3. Tell me when that's done. I'll issue access for the new device; you don't
   need to pay again.

If you exported a recovery file earlier, you can instead use "Import recovery"
under /subscriptions → Devices and recovery.

— [creator]
```

## 6. Lost key or cleared browser

Use when the reader lost the device key, cleared site data or has no recovery
file.

```text
Hi [name],

Sorry about that. There's no copy of your key on a server, so we have two ways
forward.

If you saved a recovery file: open /subscriptions → Devices and recovery →
"Import recovery" and choose the file.

If you don't have one: sign in as @[payer account] on the device you want to use,
press "Use this device" on the locked post, and tell me. I'll issue access for
that device. You don't need to pay again for the same period.

If neither works, reply and we'll sort out the simplest option.

— [creator]
```

## 7. Refund request

Use when the reader asks for money back. Adjust to your published policy.

```text
Hi [name],

I'm sorry this hasn't worked out. I can help with a refund.

Could you send me:
- the Hive account that paid;
- the transaction id (or a link to it);
- the date and amount.

Refunds are sent as a normal HBD transfer back to the paying account. Hive
payments can't be reversed automatically, so I have to send it manually, and it
won't be instant. I'll confirm the transaction id once it's sent.

One thing to know: a refund doesn't remove access by itself. If you'd also like
the membership to end, tell me and I'll stop issuing, or you can cancel at
/subscriptions.

— [creator]
```

For a partial period, add one sentence before the sign-off:

```text
Because you had access for [X] of the [period], I'll refund [amount] rather than
the full payment. If you read that as unfair, say so and we'll talk.
```

## 8. Creator offline

Use when the reader is waiting and you were away. Do not blame the reader and do
not promise instant access next time.

```text
Hi [name],

Thanks for your patience — I was offline, and access is issued by me rather than
by an automatic system, so it waited for me. That's the honest limitation of
this beta.

I've now issued your access. Reload the post and it should open. If it doesn't
and a "Check again" button is shown, press it and send me the exact message.

You won't be charged twice, and your paid period is not shortened by the wait.

— [creator]
```

If you want to set expectations for next time:

```text
I usually issue access within [time window]. If you need it sooner, reply here
and I'll do my best, but I can't promise instant access while I'm away.
```

## 9. Suspected sharing

Use when the watermark or a report suggests a member is redistributing content
or a key. Stay neutral; you may be wrong.

```text
Hi [name],

I noticed [what you saw — e.g. the watermark on a shared copy] and wanted to
check in rather than assume.

Memberships are personal, and sharing the text or a device key means the people
who support the blog are paying for it. Could you confirm whether you shared it,
and if so, stop and remove any extra device under /subscriptions → Devices and
recovery → "Remove from account"?

I'm rotating the content key for future posts either way. That protects new
work; it can't recall what's already been read. If there's context I'm missing,
tell me and we'll work it out.

— [creator]
```

## 10. Payment not showing

Use when the reader is sure they paid but nothing appears.

```text
Hi [name],

Let's find the payment. Could you send me the transaction id from your wallet
history? A link like https://banksia.io/tx/... is perfect.

The usual reasons a payment doesn't appear as a membership are:
- it was sent in HIVE instead of HBD;
- the amount didn't match the current price;
- it went to a different account;
- the memo was edited or missing.

If it's one of those, the payment is still yours and I'll refund it rather than
leave you out of pocket. If it looks correct, I'll issue access manually.

— [creator]
```

---

## 11. First reply when the report is vague

Use when you need details before you can help.

```text
Hi [name],

I can help — just need a couple of details so I don't guess:

1. The Hive account that paid.
2. The transaction id, if you have it.
3. The post you're trying to open.
4. The exact message on screen, and the device/browser.

Once I have those I'll check the payment and the grant on my side. Please don't
send any private keys or passwords — I don't need them.

— [creator]
```

## Things not to say

| Don't say | Say instead |
| --- | --- |
| "Instant access, always." | "Access is issued by me; it will be granted as soon as I issue it." |
| "It's fully private / DRM-protected." | "Members decrypt in the browser. Anyone who can read it can copy it." |
| "Send me your key and I'll fix it." | "I don't need any key or password; I can grant your device." |
| "The payment is stuck in escrow." | "There is no escrow. The payment went straight to me." |
| "I've reversed the payment." | "I've sent a separate refund transfer." |
| "It works on your custom domain." | "Premium posts unlock on banksia.io." |
| "You'll be refunded automatically." | "I'll send the refund manually and confirm the transaction id." |
