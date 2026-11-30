# W136 — Blog visibility: hide posts and tags

Date: 2026-11-30
Status: complete — implemented and tested

## Scope

Give a blog owner a local editorial filter without removing anything from Hive.
Two new posting-metadata fields:

```json
{
  "hiddenPosts": ["my-old-post", "alice/guest-post"],
  "hiddenTags": ["politics", "hive-123456"]
}
```

- `hiddenPosts` accepts a bare permlink (the owner's post), `author/permlink`,
  `@author/permlink`, `/p/permlink` and pasted Banksia/PeakD post URLs. Values
  are normalised to lowercase references. Limit: 50.
- `hiddenTags` accepts lowercase Hive tags with or without `#`. Matching is
  case-insensitive against `json_metadata.tags`, `category` and `community`.
  Limit: 20.
- Both fields are optional and default to `[]`, so existing blogs are unchanged.

## Where it applies

One pure rule in `src/services/blogVisibility.js` is used by:

- the subdomain archive and `load more`;
- pinned posts and their extra fetch;
- direct post routes (`/permlink`, `/@author/permlink`, `/p/permlink`);
- the portfolio page;
- RSS (`/rss.xml`, `/rss`) and sitemap (`/sitemap.xml`);
- origin HTML metadata for direct post URLs.

Hidden content stays public on Hive and on other front ends. This is a blog
presentation control, not an access-control mechanism, and not a moderation or
storage-policy claim.

Account reads use the existing 15-second cache; origin HTML, RSS and sitemap
responses use the existing 5-minute cache. A hard refresh (or waiting for the
cache) is expected after changing the visibility settings.

## Settings UI

`/settings/blog` now has a **Visibility** card:

- **Hide specific posts** — one reference per line.
- **Hide posts with tags** — comma or newline separated tags.

Invalid references and tags are rejected by the schema; the UI silently skips
malformed lines so a paste does not wipe the rest of the form.

## Verification

- Unit coverage: reference normalisation, owner vs contributor refs, URL inputs,
  case-insensitive tags, category/community tags, feed filtering, direct-post
  hiding, store archive filtering and direct-route `null`.
- E2E: a blog with a hidden post and hidden tag renders one card and a hidden
  direct URL shows “Post not found”; the settings UI queues the two fields.
- `bun run test` — 279 files, 2,657 tests passing.
- Build and blog E2E pass.
