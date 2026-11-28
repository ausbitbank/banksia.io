# W128 — Remove the KV-backed blog directory

Date: 2026-11-29
Status: implemented locally

## Scope

The `banksia-metadata` Worker wrote to the `BLOGS` Workers KV namespace on
every request to any `*.banksia.io` host: an account without the directory
opt-in had its (usually absent) key deleted, and an opted-in account had its
key rewritten. Deletes of absent keys still count as KV write operations, so
ordinary blog traffic and crawler probes against arbitrary subdomains exhausted
the daily free-tier write quota while the namespace stayed empty.

The directory was never the source of truth. `/api/blogs` returned a KV list of
candidate account names, and the client re-verified each account's on-chain
`claimed && directory` flags before rendering. With no directory entries to
preserve, the cheapest correct fix is to remove the KV-backed index rather than
keep repairing its write path.

## Behaviour

- The Worker has no `kv_namespaces` binding in `wrangler.jsonc`.
- The Worker no longer reads, writes or deletes KV entries. Blog hosts, OG
  previews, RSS, sitemap, robots, theme shells and CSP reports are unchanged.
- `GET /api/blogs`, `POST /api/blogs/register`, the `/blogs/directory` page,
  the settings toggle and the “Refresh directory listing” button are removed.
- The `directory` field remains accepted in blog settings for backwards
  compatibility but has no consumer; existing on-chain metadata is preserved.
- The `/blogs` landing page and `banksia.io/blogs*` routes remain, and
  `/blogs/directory` redirects to `/blogs` so old links do not 404.

## Components

| Area | Files |
| --- | --- |
| Worker | `deploy/cloudflare/metadata-worker.mjs`, `wrangler.jsonc` |
| SPA | `src/router/routes.js`, `src/pages/blogs.vue`, `src/pages/blogSettings.vue`, `src/components/CommandPalette.vue` |
| Origin | `deploy/nginx/banksia.io.conf`, `tests/unit/nginx-routes.spec.js` |
| Tests | `tests/unit/blog-directory-worker.spec.js` removed; `e2e/blog.spec.js` updated |
| Docs | `README.md`, `deploy/cloudflare/README.md`, `docs/SECURITY.md`, `docs/ROADMAP.md` |

## Authority and privacy

- No signing change and no key material touched.
- Removing the directory removes a server-side list of opted-in account names;
  the chain remains the only record of the opt-in flag.
- No new network endpoint or third-party service is introduced.

## Operator follow-up

- Deploy the Worker with `npx wrangler@4 deploy` so the KV binding and the
  `/api/blogs*` routes leave production.
- Delete the now-unused `BLOGS` namespace
  (`d1d727cfe08b4b98b019d51972437847`) in the Cloudflare dashboard after the
  deploy is verified. An unbound namespace produces no operations, so this is
  hygiene rather than a quota fix.
- Apply the nginx vhost change with
  `bash scripts/apply-nginx-remote.sh hurgenburgen apply`.

## Verification

- `bun run lint`
- `bun run test`
- `bun run build`
- Targeted Worker/nginx suites
- `bun run test:e2e`

## Remaining

- Blog discovery is intentionally absent. A future directory needs a
  chain-derived index (for example a VPS cron scanning `account_update2` ops)
  that serves a static list; it must not reintroduce a write on read.
