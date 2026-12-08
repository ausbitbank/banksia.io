# W214 — Theme System 2

Status: implemented

## Problem

The profile-skin system was expressive, but it stopped at the profile header.
A creator who built a distinctive skin still had to hand-write a separate blog
stylesheet, could not share the whole look as one file, and could not preview a
skin from a link or remix another account's work without copying JSON field by
field. Several gaps also made skins less useful in practice: only a short list of
image hosts was accepted for atmosphere, `effects.texture` validated but was not
rendered, and there was no typed surface for credits, versions, focal points,
extra profile links or a latest-and-pinned shelf.

The work had to stay backwards compatible. Existing `banksia.io/theme@1`
manifests and `banksia.io` blog settings must keep validating and rendering
without a migration, including manifests that omit every new field.

## Delivered

### P0 — correctness and sharing

- **Image policy.** Theme-authored collage URLs stay on the known-host
  allowlist. The allowlist now includes `files.banksia.io`, `images.banksia.io`,
  `steemitimages.com`, `images.ecency.com`, `i.ecency.com`, `images.3speak.tv`
  and `ipfs-3speak.b-cdn.net`. Author-owned covers and post images use a plain
  HTTPS check because the account, not the theme, owns those URLs.
- **Texture rendering.** `effects.texture` is published as
  `data-skin-texture` and drawn by a generated `.skin-scope::after` layer, so a
  texture can be combined with a backdrop. First-party `damask`, `topography`
  and `circuit` SVG textures ship in `public/statics/textures/`.
- **Import and remix.** Skin Studio accepts `?pack=`, `?theme=` and `?import=`
  links. The import dialog accepts a theme code, theme JSON, pack JSON or an
  HTTPS pack URL. Published skins expose **Remix this skin**, which seeds the
  Studio through session storage without changing the source account.
- **Theme packs.** `banksia.io/theme-pack@1` (`src/themes/pack.js`) is a JSON
  container for an optional profile theme, optional blog settings and CSS,
  credit metadata, assets and previews. Packs are size-limited, depth-limited,
  key-checked and validated before preview. `src/services/themePack.js` fetches
  a pack, merges it with the account's current metadata and builds one
  `account_update2` operation for the posting key. The Studio can download the
  current look as a pack or publish the imported skin and blog in one
  transaction.

### P1 — the whole blog, not just the header

- **Generated blog skin.** `src/themes/blogSkin.js` derives a complete
  stylesheet from the profile manifest: backdrop, header, hero, cards, type,
  tags, rules, links, buttons, image treatment and reduced-motion handling. The
  Blog site section in Skin Studio previews the generated size and applies it
  with the posting key. Advanced owners keep the existing custom-CSS field.
- **Hero focal points.** `profile.atmosphere.focus` and blog `heroFocus` share
  the same nine-value enum. The profile atmosphere and blog hero set
  `object-position` for wide and portrait covers.
- **Curated fonts and textures.** Self-hosted Fraunces and Instrument Sans
  variable fonts add `editorial` and `clean` body/display options. The new
  textures are available as both backdrop and overlay values.
- **Gallery.** `src/data/themeDemos.js` lists the fifteen hosted design studies.
  The Theme Wall has a **Demo skins** tab that links to the rendered gallery,
  install pages and packs on `files.banksia.io`.

### P2 — authoring quality

- **CSS accessibility warnings.** Blog Settings runs a non-blocking audit for
  removed focus outlines, hidden structural elements, zero-sized text, fixed
  overlays and excessive `!important`, alongside the existing contrast audit.
- **Credits and versioning.** Themes accept optional `designer`, `version` and
  `license` fields. The Skin by badge shows the designer and version, and Skin
  Studio exposes the fields without changing who signs the metadata.
- **Richer profile modules.** `profile.links` adds up to five labelled HTTPS
  links with a closed icon enum. `profile.post: 'both'` renders the latest post
  and the pinned shelf card together.

## Backwards compatibility

- New fields are optional and default in normalisation: `focus: 'center'`,
  `links: []`, empty credits and `heroFocus: 'center'`. Old manifests and blog
  settings validate unchanged.
- Old texture, background, font and post values remain in their enums. `both`
  is additive to `latest`, `pinned` and `none`.
- Existing importer paths still accept theme codes and plain theme JSON. A pack
  is detected by its schema, not required for import.
- Demo accounts with blog-only packs are handled without inventing a profile
  theme: Skin Studio shows the blog-only message and keeps the profile-skin
  publish action hidden.

## Demo pages and hosting

The fifteen galleries under `https://files.banksia.io/demos/` were regenerated
with a one-click Skin Studio link and a downloadable `<account>.pack.json`:

```text
https://files.banksia.io/demos/<account>/<account>.pack.json
https://banksia.io/settings/skin?pack=<url-encoded pack>
```

`deploy/nginx/files.banksia.io.conf` adds
`Access-Control-Allow-Origin "*"` so the Studio can fetch those packs. The host
remains read-only and only allows `GET` and `HEAD`.

## Verification

- `bun run lint` — ESLint, theme-token check, ARIA-label check and docs check.
- `bun run test` — 432 files and 4052 unit tests pass.
- `bun run build` — SPA production build succeeds.
- `bun run test:e2e` — 287 Chromium tests pass. Six `waitForApp` timeouts from
  the full parallel run passed when re-run individually, so they were resource
  contention rather than theme regressions.
- `bun run test:affected` / targeted specs cover theme packs, blog skin CSS,
  contrast and accessibility warnings, schema additions, blog settings and the
  profile skin/shelf.
- Demo regeneration: `bun verify-all.mjs` and `bun verify-existing.mjs` in the
  demo workspace validate every hosted theme, CSS and settings payload; all
  fifteen packs build and every gallery, install page and README links at least
  one pack.
