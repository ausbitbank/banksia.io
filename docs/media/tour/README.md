# Banksia product tour

A 37.5-second, 1920×1080, 30 fps tour of the Banksia surfaces, rendered with
[HyperFrames](https://github.com/heygen-com/hyperframes) 0.10.40.

- Final cut: [`../banksia-tour.mp4`](../banksia-tour.mp4)
- Poster: [`../banksia-tour-poster.webp`](../banksia-tour-poster.webp)
- Composition: `index.html` plus `compositions/01-home.html` … `15-end.html`
- Media: `assets/clips` (live 1440×810 captures), `assets/stills`, `assets/audio`, `assets/brand`

## Re-render

```bash
npx --yes hyperframes@0.10.40 check
npx --yes hyperframes@0.10.40 render -o ../banksia-tour.mp4 --crf 20 --video-frame-format png
```

`check` validates the composition; `render` writes the MP4 next to this
directory. The `.hyperframes` artifact directory is generated and ignored.

## Media provenance

- Live captures: banksia.io in Chromium at 1440×810, signed out, analytics
  consent pre-set to denied.
- Music: derived from the Banksia devlog promo bed, time-stretched to 37.5 s.
- SFX: `whoosh-short` and `click-soft` from Pixabay's free sound-effect library
  (no attribution required).
- Blog and Lightning inserts: curated captures already published under
  `docs/screenshots/`.
