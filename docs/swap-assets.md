# Swap asset listing policy

Banksia does **not** accept swap asset listing requests. The curated routes on
[`/swap`](https://banksia.io/swap) are chosen internally and changed only when a
maintainer verifies the partner pairing and updates the contract check.

This policy exists so the answer is the same for every request. If your asset
is not in the curated list, it is not a judgement about the project: Banksia
keeps a deliberately small list of HIVE-out routes and routes everything else
through the SwapSpace widget on `/swap` when SwapSpace supports it.

## What is curated

The list lives in [`src/config/swap.js`](../src/config/swap.js). As of
2026-12-30:

| Asset | Network | Curated partners |
| --- | --- | --- |
| BTC | Bitcoin | SimpleSwap, SwapZone, Changelly |
| ETH | Ethereum | SimpleSwap, SwapZone, Changelly |
| SOL | Solana | SimpleSwap, SwapZone, Changelly |
| LTC | Litecoin | SimpleSwap, SwapZone, Changelly |
| DOGE | Dogecoin | SimpleSwap, SwapZone, Changelly |
| XMR | Monero | SimpleSwap, SwapZone, Changelly |
| XNO | Nano | SimpleSwap, SwapZone |

HIVE is the only curated send asset. HBD is not offered by the curated
cross-chain partners; the page links to the internal market so users can
convert HBD to HIVE first.

XNO was added on 2026-12-30 after a community request ([#404](https://github.com/ausbitbank/banksia.io/issues/404)).
SimpleSwap and SwapZone both exposed a public HIVE/XNO pair, and the contract
check now verifies both partners and the exchange listings. No partner asset
was added without two independent partners.

ChangeNOW was removed on 2026-12-30: its public v2 currency list no longer
included HIVE, so it could not back a curated HIVE-out route.

USDT (TRC20) was removed from the curated list on 2026-12-30. No Tron-network
asset is offered in the curated routes; assets supported by SwapSpace remain
reachable through the long-tail widget.

## Rules for adding an asset

An asset is added only if all of these hold:

1. At least two independent curated partners expose a public HIVE/<asset> pair
   in their own listing pages or API.
2. The entry identifies the network explicitly. Tokens that exist on several
   chains (USDC, for example) get one entry per network; the ticker alone is not
   enough.
3. Each partner's listing and pair page is checked by
   [`scripts/swap-contract-check.mjs`](../scripts/swap-contract-check.mjs), and
   the day-to-day live check still passes.
4. The wallets/users can actually complete the partner's deposit and payout
   flow for that network, including the memo or username requirements.
5. A maintainer updates the registry, the contract check, the unit/E2E tests
   and the docs in the same change.

Banksia does not accept payment for placement, does not promise coverage, and
may remove an asset when a partner stops supporting it. Partners set their own
fees, KYC/AML rules and refund policies; Banksia never holds funds or keys.

## Long-tail assets

`/swap` has a second mode, **Swap any asset**, which loads the SwapSpace widget
on demand. SwapSpace supports 1,500+ assets in both directions. Its catalog
controls availability there; an asset appearing in the widget is not a Banksia
endorsement, and it is not part of the curated list.

If you want a swap for an asset outside the table above, use that widget or
another reputable exchanger. There is no Banksia listing queue.

## Requesting or reporting

- **New asset requests** are closed automatically. The issue template leads
  with this policy; no queue is kept.
- **A curated route is broken?** Open a bug report naming the partner and pair.
  We will check the contract and either fix the route or remove the asset.
- **A partner is not responding or a swap is stuck?** Banksia cannot view or
  recover partner orders. Contact the partner's support with your exchange ID;
  see the safety notes on `/swap`.
