# Giphy GIF search

The post composer and the comment form have a GIF button that opens a GIPHY
search dialog. Selecting a GIF inserts a normal Markdown image at the cursor:

```md
![Party parrot](https://media.giphy.com/media/…/giphy.gif)
```

It works in the Write editor and the comment box. The Visual editor receives the
same Markdown through the existing image action, so the post body stays portable.

## Turn it on

1. Create an app and API key at <https://developers.giphy.com/dashboard/>.
2. Add the key to the build environment (`.env` on the machine that runs
   `bun run build` / `./scripts/deploy.sh`):

   ```bash
   VITE_GIPHY_API_KEY=your_key_here
   VITE_GIPHY_RATING=pg-13
   ```

3. Rebuild and deploy. `VITE_*` values are baked into the bundle, so a restart
   alone is not enough.

Leave `VITE_GIPHY_API_KEY` empty and the GIF button is hidden. Nothing calls
GIPHY until a key is present.

## Behaviour

- Opening the dialog loads trending GIFs. Typing searches after a 350 ms pause.
- Results are cached for five minutes and requests are de-duplicated, which
  matters on a beta key.
- `VITE_GIPHY_RATING` accepts `g`, `pg`, `pg-13` or `r` (default `pg-13`).
- A 429 shows a rate-limit message instead of an empty grid.
- The dialog displays **Powered by GIPHY** as required by the API terms.

## Cost and limits

GIPHY keys start as **beta** keys with roughly **100 calls per hour**. That is
fine for a young community, not for a busy public site. Production keys require
an application and are paid. The client-side requirement is part of the terms:
do not proxy search or rehost the media.

If the production price is a blocker, the current alternative is
[Klipy](https://klipy.com), which is what Discord and Bluesky moved to after the
Tenor API shut down on 30 June 2026. Klipy is free and its API mirrors Tenor's,
so the provider can be swapped behind `src/services/gifSearch.js` without
touching the picker.

## Security and privacy

- GIPHY requires the request to come from the browser; the app does not proxy it.
- The CSP already allows `https:` for `connect-src` and `img-src`, so
  `api.giphy.com` and `media.giphy.com` work without a header change.
- The API key is public by design (it ships in the bundle). Treat it as
  rate-limit protection, not a secret.
- Only the search term leaves the browser. No post body, account or comment is
  sent to GIPHY.

## Tests

```bash
bun run test:affected
bun run lint
```

`tests/unit/gifSearch.spec.js` covers URL construction, rating normalisation,
result mapping, the rate-limit path and the cache. Manual check: open
`/compose`, click the GIF button, search, insert, preview, and do the same in a
comment.
