# W160 — Creator dashboard density and language pass

Date: 2026-12-01
Status: implemented and verified locally

## Shipped

- **Member table**: removed the reader-key and plan columns. Members show account
  and device count; the reader key remains in the member detail panel. This
  removes the widest columns and the main cause of horizontal overflow.
- **Backup watcher**: when a relay is active, the tab watcher no longer occupies
  a primary card at the top. It is a compact **Backup watcher** block under
  *Relay, keys and backups*; the main card remains only for blogs without a
  relay.
- **Unlock card**: no longer suggests creating a second vault for a blog that
  already sells memberships. It offers **Import encrypted backup** and scrolls to
  the import form.
- **Duplicate pending banner**: hidden when the Next step card already says
  members are waiting.
- **Members-only posts**: table reduced to Post, Access (whole post/section) and
  Edit/View. Key ids and byte sizes are no longer part of the default view.
- **Plan & settings**: shows price, billing cadence, name and payment count;
  product reference, container and recurrence hours moved under Technical
  details.
- **Earnings**: adds This period, All time and Active recurring totals beside the
  payments CSV.
- Jump nav now points at the clearer section names.

## Verification

- Vault dashboard/relay unit tests: **42 passing**.
- Full Vault E2E: **30/30 passing**, updated for the smaller member table and
  scoped technical details.
- `bun run build` — succeeded.
- ESLint clean for the changed files.

## Remaining

- The dashboard is still one page; tabs or a guided setup flow remain future
  work.
- Revenue totals are HBD-only and use the bounded history window.
- Reader-key and technical fields are intentionally available in member details
  and Technical details rather than the default view.
