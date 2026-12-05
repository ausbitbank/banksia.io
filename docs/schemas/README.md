# Banksia shop schemas

These schemas document the parts of a Hive Open Market product that Banksia
reads and writes. They are implementation guidance, not a claim of ownership
over HOM: the canonical HOM spec is still the launch post plus the reference
backend.

- `hom-product.schema.json` — the product keys in `json_metadata`.
- `hom-purchase-memo.schema.json` — the JSON memo on a `transfer` or
  `recurrent_transfer`.
- `banksia-shop-review.schema.json` — the opt-in purchase-bound review block on
  a product reply.
- `banksia-shop-shipping.schema.json` — optional namespaced fulfilment metadata.
  Banksia documents it but does not add shipping to checkout yet.

Rules that matter for compatibility:

1. Chain data wins. A catalog or index price/status/seller is never trusted for
   money.
2. `price` is whole currency units with at most three decimals. The market API's
   `price` is milli-units and is discovery-only.
3. `subscription_recurrence` is whole hours, 24–8760, and is absent on one-time
   products.
4. A Hive `recurrent_transfer` is a plan, not a payment. The actual payments are
   `fill_recurrent_transfer` virtual operations.
5. Banksia extensions live under namespaced keys (`banksia_*`) or the memo
   `custom` object and must be safe for other HOM clients to ignore.
