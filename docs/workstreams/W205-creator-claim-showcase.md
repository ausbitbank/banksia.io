# W205 — Claim wizard, showcase and blog reading polish

Status: **implemented and verified locally; deployed in production build
`cd96d303` (2026-12-07).**

This slice makes the creator path visible and pleasant without changing the
signing, payment or blog-settings model. It adds a focused claim wizard, a
public showcase, a share action on blog hosts, and a few reading details that
make a Banksia blog feel finished.

## Scope

### Claim wizard — `/claim` and `/start-blog`

- Three steps: find the Hive account, choose a title/description/theme, review
  and claim.
- A live in-page preview uses the real built-in blog theme tokens, so the author
  sees the palette and typography before writing anything.
- Claiming reuses `claimBlog`; an already-claimed blog uses `updateBlog` and
  preserves every existing setting.
- The claim queues one `account_update2` posting-key operation through the
  existing `$hiveStore.addToQueue` path. Nothing is broadcast or published until
  the author approves it in the signing queue.
- The done step copies the blog link, opens the signing queue, links to the live
  blog, and points at domains, memberships and RSS.
- `/start-blog` redirects to `/claim`; `/blogs` and the unclaimed blog banner
  link into the wizard with `?account=<name>`.

Files:

- `src/pages/claim.vue`
- `src/services/claimWizard.js`
- `src/router/routes.js`
- `src/pages/blogs.vue`
- `src/pages/blog/BlogHome.vue`

### Showcase — `/showcase`

- A small, hand-curated set of example blogs (`src/data/showcase.js`), not a
  directory or ranking.
- Cards show the avatar, title, handle, theme, description, tags, live link and
  RSS link.
- The page ends with a claim CTA and a "suggest a blog" link.

Files:

- `src/pages/showcase.vue`
- `src/data/showcase.js`
- `src/router/routes.js`
- `src/layouts/MainLayout.vue`

### Blog share and reading details

- A **Share** action in the blog header uses the Web Share API when available and
  falls back to copying the blog URL.
- A thin reading-progress bar on blog posts, driven by a passive scroll/resize
  listener and removed on unmount.
- Print styles hide chrome, actions and cover art; body copy prints at 11pt with
  underlined links and wrapped code blocks.
- Footnote, `sup` and `mark` styling for rendered Hive content.

Files:

- `src/layouts/BlogLayout.vue`
- `src/pages/blog/BlogPost.vue`

### Import guide — `/import`

- A practical three-step migration surface: bring posts, clean the subscriber
  CSV, keep the old RSS feed.
- **Post import:** select a Substack/Medium ZIP, loose HTML files, WordPress
  WXR XML, Markdown or a Banksia draft JSON. `src/services/postImport.js`
  unzips in the browser with `fflate`, converts the useful HTML into Markdown,
  extracts the title/description/cover/tags, and returns normal draft shapes.
  The page merges them into local storage with `mergeImportedDrafts` and
  `writeDrafts`; the creator reviews them in `/compose`.
- The subscriber CSV is parsed in the browser by
  `src/services/emailImport.js`; the page reports valid, duplicate and skipped
  addresses and offers a cleaned CSV download or copy. Nothing is uploaded.
- ZIP entries are filtered to text exports under 2 MB each, with a 300-entry
  ceiling. Images keep their public URLs; the page tells the creator to review
  embeds before publishing.
- Links from the claim done step, blog settings studio and the site footer.

Files:

- `src/pages/import.vue`
- `src/services/emailImport.js`
- `src/services/postImport.js`
- `src/router/routes.js`
- `src/layouts/MainLayout.vue`
- `src/pages/claim.vue`
- `src/pages/blogSettings.vue`

### Newsletter and studio entry points

- The `newsletter` blog setting is a small, public schema: enabled, provider
  (`buttondown` or `custom`), Buttondown username or HTTPS form action, heading,
  note and button label. No API keys are stored on chain.
- `BlogNewsletter.vue` renders a real email signup in the blog footer when the
  setting is enabled. Buttondown forms post to its hosted embed endpoint; a
  custom provider uses its own HTTPS form action. The reader stays on the blog
  because the form opens the provider in a new tab.
- Blog settings now edits the newsletter settings, shows the blog RSS feed and
  keeps a copy/preview action.
- Blog settings also has a **Your studio** card linking to Memberships,
  Analytics, Custom domain, Import and Showcase.

Files:

- `src/services/newsletter.js`
- `src/components/blog/BlogNewsletter.vue`
- `src/services/blogSettings.js`
- `src/pages/blogSettings.vue`
- `src/layouts/BlogLayout.vue`

### Studio pass

- Blog settings' **Your studio** cards now show live state: membership price and
  cadence, custom domain, and newsletter on/off.
- The Vault dashboard adds **New members this period**, counting first-time
  payers only so renewals do not inflate the number.

Files:

- `src/pages/blogSettings.vue`
- `src/pages/blogVault.vue`
- `src/services/vaultDashboard.js`
- `tests/unit/vault-dashboard.spec.js`

### SEO and deployment surfaces

- `/claim` and `/showcase` are added to the prerender route list, sitemap route
  config and the nginx exact-location metadata blocks, so direct navigation gets
  the right title/description shell instead of the generic 404 shell.

Files:

- `scripts/lib/prerender-meta.mjs`
- `scripts/lib/sitemap.mjs`
- `deploy/nginx/banksia.io.conf`

## Authority, privacy and payment impact

- No new authority. The claim still uses the existing posting-key
  `account_update2` operation and the existing signing queue.
- No custody, escrow, payment or entitlement change.
- No new server data. The showcase is a static client list; the newsletter card
  only displays the public RSS URL.
- The reader-facing blog remains read-only on custom domains.

## Verification

Local:

- `bunx vitest run tests/unit/claim-wizard.spec.js` — 8 new tests pass.
- `bunx vitest run tests/unit/email-import.spec.js tests/unit/claim-wizard.spec.js` — 13 tests pass.
- `bunx vitest run tests/unit/post-import.spec.js` — 12 tests pass, including a real ZIP round-trip.
- `bunx vitest run tests/unit/claim-wizard.spec.js tests/unit/blog-settings.spec.js tests/unit/blog-host.spec.js` — 74 tests pass.
- `bun run test:fast` — 3,807 passed, 52 slow skipped at the studio pass tree.
- `bun run test:e2e -- e2e/blog.spec.js` — 43 passed, including `/claim`, `/showcase`, a real Markdown import into local drafts and a rendered Buttondown signup.
- `bunx eslint` on every changed source/config file — clean.
- `bun run build` — succeeded and generated the SPA, sitemap and feed.

Not run: Playwright E2E, axe pass, deployment and a live claim smoke. The claim
path is covered by the existing blog-settings tests and the new helper tests; a
live two-account claim should be run before the wizard is advertised.

## Follow-ups

- Re-upload imported images to Hive/IPFS instead of keeping the old public URLs.
- Add a first-party newsletter option that does not require a third-party form.
- Creator-dashboard metrics are now on the Vault dashboard: MRR, active members,
  next renewal and the per-level breakdown.
- Consider a `Powered by Banksia` badge variant that is removable for supporters;
  the footer already carries the attribution.
- Run the claim wizard through the functional E2E suite and axe at 390/1440.
