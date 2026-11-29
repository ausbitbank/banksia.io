# Blog font library

Self-hosted variable fonts available to every blog stylesheet at a stable,
same-origin path. The production CSP allows `font-src 'self'`, so blog CSS must
not depend on a third-party font CDN.

| File | Family | Axis | License |
| --- | --- | --- | --- |
| `fraunces.woff2` | Fraunces | weight 100–900 | SIL Open Font License 1.1 (`OFL-Fraunces.txt`) |
| `fraunces-italic.woff2` | Fraunces Italic | weight 100–900 | SIL Open Font License 1.1 (`OFL-Fraunces.txt`) |
| `instrument-sans.woff2` | Instrument Sans | weight 400–700 | SIL Open Font License 1.1 (`OFL-InstrumentSans.txt`) |

Use them from custom CSS with root-relative URLs:

```css
@font-face {
  font-family: Fraunces;
  src: url("/statics/fonts/fraunces.woff2") format("woff2");
  font-weight: 100 900;
  font-style: normal;
  font-display: swap;
}
```
