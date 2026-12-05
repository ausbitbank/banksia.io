# SEO post-deploy runbook

Run after every production deploy that changes metadata, sitemaps, robots.txt,
or account/post routing. Origin: `https://banksia.io`.

## 1. Smoke test the deployment

```bash
bun run seo:check
# other origin:
node scripts/check-seo-surfaces.mjs --base=https://staging.example
```

Exit 0 means: robots lists both sitemaps, both sitemaps are valid `<urlset>`s
with `<loc>` entries, `/@ausbitbank/posts` sends `x-robots-tag: noindex, follow`,
an unknown account serves noindex HTML without a homepage canonical, a tagged
post canonicalises to `/@author/permlink`, `/b/1` and `/proposals/392` carry
chain-verified canonical metadata, and an unknown token shell is noindexed.

If it fails, stop and fix the deploy before touching Search Console or the cache.

### Legacy host caveat

`hive.ausbit.dev/` and non-`@` paths return the origin 301. Cloudflare currently
issues a managed challenge for literal `@account` paths before the origin sees
them, so legacy account/post URLs are not redirected for crawlers. Add a WAF
exception or a Redirect Rule for `hive.ausbit.dev/@*` in the `ausbit.dev` zone
(Rulesets/WAF edit permission required), then re-test with:

```bash
curl -sSI -A 'Googlebot/2.1' https://hive.ausbit.dev/@ausbitbank | grep -iE 'HTTP/|location'
```

## 2. Cloudflare cache purge

Cached copies can outlive the deploy. In the Cloudflare dashboard for the
`banksia.io` zone: **Caching → Configuration → Purge Cache → Custom Purge**, then
purge exactly these URLs (one per line):

```
https://banksia.io/robots.txt
https://banksia.io/sitemap.xml
https://banksia.io/sitemap-posts.xml
```

API equivalent (zone ID and token with Cache Purge permission):

```bash
curl -X POST "https://api.cloudflare.com/client/v4/zones/$CF_ZONE_ID/purge_cache" \
  -H "Authorization: Bearer $CF_API_TOKEN" \
  -H "Content-Type: application/json" \
  --data '{"files":[
    "https://banksia.io/robots.txt",
    "https://banksia.io/sitemap.xml",
    "https://banksia.io/sitemap-posts.xml"
  ]}'
```

Verify: `curl -sI https://banksia.io/robots.txt | grep -i cf-cache-status`
should not report a stale `HIT` from before the purge. Re-run
`bun run seo:check`.

## 3. Google Search Console

1. Open the `banksia.io` property (**Settings → Ownership** should already be
   verified; re-verify DNS if the property is missing).
2. **Sitemaps → Add a new sitemap**, submit `sitemap.xml`. Then submit
   `sitemap-posts.xml`. Both should show **Success** within 24–48 hours; the
   posts sitemap may report “Discovered URLs” rather than immediate indexing.
3. **Pages → Why pages aren't indexed**: confirm account sub-feeds
   (`/@user/posts`, `/blog`, `/feed`, `/replies`, etc.) appear under
   **Excluded by ‘noindex’ tag** or **Crawled – currently not indexed**. This is
   expected: only `/@user` and individual posts are indexable.
4. **Sitemaps** should not report “Couldn't fetch”. If it does, check the
   origin returns 200 and not `text/html`, then re-purge the sitemap URL.
5. Use **URL Inspection** on `/`, one post, and `/@ausbitbank`; “Test live URL”
   must show the canonical and no accidental noindex.

## 4. CSP reports and analytics

- CSP reports post to `/csp-report`; the origin returns 204 with
  `x-hive-meta: csp-report`. After deploy, tail the origin/nginx log and confirm
  reports still arrive for the new build. A sudden burst of `script-src` or
  `style-src` violations means a new asset was blocked — check the report's
  `blocked-uri` / `document-uri` before relaxing the policy.
- Analytics: watch organic sessions and referral traffic for 48 hours. A drop in
  organic impressions with unchanged rankings usually means a canonical or
  robots regression. Check the “not indexed” reasons again if impressions fall.
- Watch 404s for `/sitemap*.xml`, `/robots.txt`, and account sub-feeds; these
  indicate a cache purge or nginx route regression rather than a content issue.
