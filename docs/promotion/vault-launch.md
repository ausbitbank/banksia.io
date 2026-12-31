# Banksia Vault launch kit

Date: 2026-11-30
Status: copy ready; re-run the live smoke and complete the checklist before the public announcement

This is the public-promotion pack for Banksia Vault. It is deliberately honest
about the beta limits: the point is to attract writers who value ownership and
readers who want to support them, not to promise a full Substack replacement.

## Positioning

**One line:** Members-only writing that stays yours.

**Short description:** Banksia Vault lets a Hive blog sell members-only posts
for HBD. The creator encrypts the locked part in the browser, readers pay the
creator directly, and Banksia takes 0%.

**Long description:** A Banksia blog can now keep the public post public and put
the rest behind a membership. The creator writes normally, marks a section or a
whole post as members-only, and publishes. The browser encrypts the locked text
before it reaches Hive. A reader pays the creator in HBD, receives a key for
their account, and decrypts the post locally. No platform balance, no escrow and
no server-side copy of the plaintext.

## Who it is for

- Writers with an existing Hive audience who want a simple paid tier.
- Bloggers who already publish on Hive and do not want to move their archive.
- Readers who would rather pay a creator directly than rent access through a
  platform.

## What is shipped

- Up to three membership levels per blog, priced in HBD. The first is the
  default; a legacy single-plan vault still reads as one level.
- Monthly recurring payments, or a one-month payment.
- A locked section inside a public post, or a whole members-only post, with
  per-tier encrypted sections where higher levels inherit lower-tier access.
- Public teaser for every locked post, with paywall SEO markup.
- Encrypted text with a per-period keyring and a reader key held on the reader's
  device.
- Full-archive access for new members.
- Reader watermark.
- Member management at `/subscriptions`: plans, payments, access and device keys.
- Creator dashboard with subscribers, access updates, revenue CSV and share
  links.
- Device authorization and passphrase-encrypted recovery.
- Optional relay for offline creators, under advanced tools. The self-hosted
  relay is open source: <https://github.com/ausbitbank/banksia-vault-relay>.
- 0% platform fee.

## What is not shipped

Say this plainly in public:

- No trial, gift, coupon, annual, lifetime or metered plans.
- Text and links only. Images and videos keep public URLs once known.
- Custom domains are read-only for premium content; members read on
  `banksia.io`.
- Access is issued by the creator's dashboard unless auto-issue is on while the
  tab is open, or a relay is configured. A reader may wait while the creator is
  offline.
- Price changes apply to new subscriptions; existing recurring payments keep
  their amount until the reader updates them.
- No email list or newsletter delivery.
- No DRM. A determined member can copy what they can read.

## Announcement post (Hive / blog draft)

> **Members-only writing that stays yours**
>
> Hive writers have always owned their words. Today we are making it possible to
> charge for them without handing the relationship to a platform.
>
> **Banksia Vault is live for Banksia blogs.**
>
> A blog can now keep a public teaser and lock the rest for members. You can set
> up to three membership levels in HBD. Readers pay you directly. Banksia takes
> 0%.
>
> **How it works**
>
> 1. Turn on memberships in your blog settings. Give the membership (or each of
>    up to three levels) a name, a price and a short list of what members get.
> 2. Write as usual. Mark a section as members-only, or lock the whole post. The
>    locked text is encrypted in your browser before it is published.
> 3. Share your membership page. Readers pay in HBD from their own Hive wallet.
> 4. Your dashboard gives each member access. The post unlocks in their browser;
>    the key stays on their device.
>
> There is no platform balance and no escrow. The payment is a normal Hive
> transfer, and the content keys are yours.
>
> **What members get**
>
> Every members-only post on the blog, the full members-only archive, and a
> reading experience that does not depend on a central server. Members can manage
> or cancel from `/subscriptions` and export an encrypted recovery file for a new
> device.
>
> **What this is not**
>
> This is a focused beta. Up to three support levels per blog. Text and links, not encrypted media.
> Access is issued by the creator, so a reader may wait while the creator is
> offline, unless auto-issue or a relay is running. Custom domains still send
> premium reads to banksia.io. And no system can stop a member from copying what
> they can read — this is about fair support, not DRM.
>
> **Try it**
>
> - Start a blog: https://banksia.io/settings/blog
> - See how memberships work: https://banksia.io/blogs
> - Read the protocol and limits: https://github.com/ausbitbank/banksia.io/tree/master/docs
>
> Questions or a bug? Reply to this post or open an issue:
> https://github.com/ausbitbank/banksia.io/issues
>
> If you already write on Hive, your archive is already there. Claim the blog,
> turn on memberships, and keep writing.

## Short social thread

1. Hive writers own their words. Now they can sell them without a platform
   middleman. Banksia Vault is live for Banksia blogs. 0% fee, direct HBD.
2. Set up to three membership levels. Keep a public teaser. Lock a section or a
   whole post. The locked text is encrypted in your browser before it reaches Hive.
3. Readers pay you directly from their Hive wallet. No escrow, no platform
   balance, no monthly payout hold.
4. Members unlock in the browser with a key held on their device. The creator
   dashboard issues access; `/subscriptions` handles plans, payments and device
   recovery.
5. Honest limits: text-first, up to three levels, custom domains read-only, and
   access is creator-issued while this is a beta. No DRM.
6. If you already publish on Hive, your archive is already there. Claim
   `you.banksia.io`, turn on memberships and share one link.

## Reader FAQ

**Do I need a Hive account?**
Yes. The membership is tied to the account that pays, so it works on another
device when you sign in.

**What do I pay with?**
HBD from your Hive wallet. You approve the payment in your wallet or the Banksia
signing queue.

**How do I cancel?**
Open `/subscriptions` and cancel the recurring payment. Access continues until
the paid period ends.

**Can I read on my phone?**
Yes. Sign in with the same Hive account, or use **Use this device** on the
paywall to request access for that device.

**What if I lose my device?**
Use the encrypted recovery file from `/subscriptions`, or ask the creator to
re-issue access.

**Can I share my membership?**
The watermark shows which account unlocked the post. Sharing the key or the text
is not supported, and creators can rotate keys for future content.

## Author FAQ

**What does it cost?**
0% platform fee. You pay normal Hive transaction costs, and readers pay you
directly.

**Where does the money go?**
Straight to your Hive account. Banksia never holds it.

**Can I keep some posts free?**
Yes. Free and members-only posts live side by side, and every premium post keeps
a public teaser.

**Do I need to be online?**
To issue new access, yes, unless auto-issue is running while your dashboard tab
is open or a relay is configured. Existing members can read without you.

**Can I change the price?**
Yes. New subscriptions use the new price; existing recurring payments keep their
current amount until the reader updates them.

**What about images?**
Text and links are encrypted. Images keep public URLs, so do not put private
images behind the paywall.

## Demo script for a live smoke

Use two accounts: a creator and a reader/payer.

1. Creator opens `/settings/blog`, turns on memberships, sets a small price and
   publishes.
2. Creator writes a post with a public teaser and a locked section, unlocks the
   vault and publishes.
3. Logged-out reader opens the post: teaser visible, locked text absent from the
   DOM and network, paywall readable on mobile.
4. Reader signs in, opens the membership page, approves the HBD payment.
5. Creator dashboard shows the new subscriber and issues access.
6. Reader returns to the post and unlocks; reload persists; no plaintext in
   storage.
7. Reader opens `/subscriptions`, sees the plan and payment, cancels.
8. Creator rotates the period; the expired grant shows the renewal paywall.
9. Re-issue access; reader unlocks again.
10. Check the blog home callout, the Members badge and the apex account card.

Record the transaction IDs and post URLs in the workstream note.

## Screenshot shot list

Capture at 1440×900 and 390×844 with a real or realistic demo blog:

1. Blog home with the membership callout and a Members badge.
2. Locked post with the public teaser and paywall.
3. Membership page with price, benefits and payment choice.
4. Apex account page with the membership card.
5. Creator dashboard overview and share links.
6. Subscriptions page with an active plan.
7. Unlocked post with the Member badge and watermark.

Do not show real reader keys, wallet balances or a real account's private data.

## Launch checklist

- [ ] Deploy the SPA and the origin metadata service; verify `/subscribe*`,
      `/subscriptions*` and `/settings/blog*`.
- [ ] Run the two-account live smoke above.
- [ ] Check the Paper theme's filled buttons and a high-contrast theme.
- [ ] Check mobile paywall, subscribe, blog home, account card, dashboard and
      subscriptions.
- [ ] Verify paywall JSON-LD and the teaser on a premium post.
- [ ] Choose a support channel and link it from the blog About/Contact pages.
- [ ] Confirm the public copy matches the shipped limits.
- [ ] Publish the announcement and pin it.
- [ ] Share the thread and one live example blog.
- [ ] Watch the first week: paywall views, subscribe starts, payments, access
      issued, cancellations and reader replies.

## Do not say

- “Fully private” or “DRM” — members can copy what they can read.
- “Instant access, always” — the creator must issue access unless auto-issue or
  a relay is running.
- “Encrypted media” — v1 is text and links; images keep public URLs.
- “Works on your own domain” — premium reads happen on the apex.
- “Replace Substack” — there is no email list or fiat checkout yet.

## References

- Workstreams: [`W126-vault-public-ux.md`](../workstreams/W126-vault-public-ux.md),
  [`W206-membership-levels.md`](../workstreams/W206-membership-levels.md) and
  [`W207-tiered-post-sections.md`](../workstreams/W207-tiered-post-sections.md)
- Protocol: [`docs/integrations/vault-protocol.md`](../integrations/vault-protocol.md)
- Security model: [`docs/SECURITY.md`](../SECURITY.md)
- Research and rationale: [`docs/research/members-only-content.md`](../research/members-only-content.md)
