// Generate a complete blog stylesheet from a profile theme manifest.
//
// The generated CSS is app-owned: every value comes from a closed enum, a
// token or a fixed template. It lets a creator apply the same visual language
// to their blog without hand-writing CSS, while Blog Settings keeps the
// advanced CSS escape hatch.

import { shapeVarsFor } from './tokens'

const PATTERNS = {
  mesh: [
    'radial-gradient(ellipse at 18% 10%, color-mix(in srgb, var(--c-primary) 18%, transparent), transparent 52%)',
    'radial-gradient(ellipse at 82% 24%, color-mix(in srgb, var(--c-accent) 14%, transparent), transparent 48%)',
    'radial-gradient(ellipse at 50% 100%, color-mix(in srgb, var(--c-info) 12%, transparent), transparent 56%)'
  ],
  aurora: [
    'radial-gradient(ellipse at 20% 0%, color-mix(in srgb, var(--c-primary) 24%, transparent), transparent 52%)',
    'radial-gradient(ellipse at 80% 20%, color-mix(in srgb, var(--c-accent) 20%, transparent), transparent 48%)'
  ],
  horizon: [
    'linear-gradient(to top, color-mix(in srgb, var(--c-accent) 18%, transparent), transparent 44%)',
    'repeating-linear-gradient(to bottom, color-mix(in srgb, var(--c-primary) 14%, transparent) 0 1px, transparent 1px 36px)'
  ],
  starfield: [
    'radial-gradient(circle at 15% 20%, color-mix(in srgb, var(--c-text) 34%, transparent) 1px, transparent 1.5px)',
    'radial-gradient(circle at 72% 34%, color-mix(in srgb, var(--c-text) 26%, transparent) 1px, transparent 1.5px)',
    'radial-gradient(circle at 42% 78%, color-mix(in srgb, var(--c-text) 30%, transparent) 1px, transparent 1.5px)'
  ],
  grid: [
    'linear-gradient(to right, color-mix(in srgb, var(--c-primary) 7%, transparent) 1px, transparent 1px)',
    'linear-gradient(to bottom, color-mix(in srgb, var(--c-primary) 7%, transparent) 1px, transparent 1px)'
  ],
  scanlines: ['repeating-linear-gradient(0deg, color-mix(in srgb, var(--c-text) 3%, transparent) 0 1px, transparent 1px 4px)'],
  grain: ['radial-gradient(circle at 30% 30%, color-mix(in srgb, var(--c-text) 3%, transparent) 0 1px, transparent 1px)'],
  paper: ['repeating-linear-gradient(0deg, transparent 0 3px, color-mix(in srgb, var(--c-text) 3%, transparent) 3px 4px)'],
  leaves: [
    'radial-gradient(ellipse at 12% 18%, color-mix(in srgb, var(--c-primary) 16%, transparent), transparent 34%)',
    'radial-gradient(ellipse at 86% 72%, color-mix(in srgb, var(--c-accent) 14%, transparent), transparent 30%)'
  ],
  hex: ['url("/statics/textures/damask.svg")'],
  damask: ['url("/statics/textures/damask.svg")'],
  topography: ['url("/statics/textures/topography.svg")'],
  circuit: ['url("/statics/textures/circuit.svg")']
}

const SIZES = {
  mesh: 'auto',
  aurora: 'auto',
  horizon: 'auto',
  starfield: '180px 180px, 240px 240px, 320px 320px',
  grid: '56px 56px, 56px 56px',
  scanlines: 'auto',
  grain: '18px 18px',
  paper: 'auto',
  leaves: 'auto',
  hex: '120px 120px',
  damask: '140px 140px',
  topography: '280px 280px',
  circuit: '180px 180px'
}

function pattern (theme) {
  const key = theme?.profile?.background || theme?.effects?.texture || 'mesh'
  const layers = PATTERNS[key] || PATTERNS.mesh
  return { image: layers.join(', '), size: SIZES[key] || 'auto' }
}

function avatarFrame (value) {
  switch (value) {
    case 'ring': return 'border: 2px solid var(--c-primary); box-shadow: 0 0 0 5px color-mix(in srgb, var(--c-primary) 16%, transparent);'
    case 'hex': return 'border-radius: 28%; border: 2px solid var(--c-primary); transform: rotate(45deg);'
    case 'halo': return 'box-shadow: 0 0 0 4px color-mix(in srgb, var(--c-primary) 28%, transparent), 0 0 34px color-mix(in srgb, var(--c-accent) 34%, transparent);'
    case 'orbit': return 'box-shadow: 0 0 0 2px var(--c-primary), 0 0 0 7px color-mix(in srgb, var(--c-accent) 22%, transparent);'
    case 'pixel': return 'border-radius: 4px; image-rendering: pixelated; border: 3px solid var(--c-primary);'
    case 'ticket': return 'border-radius: var(--skin-radius-card, 8px); border: 2px dashed var(--c-primary);'
    default: return 'border-radius: 50%;'
  }
}

function nameplate (value) {
  switch (value) {
    case 'gradient': return 'background-image: linear-gradient(100deg, var(--c-text-strong), var(--c-primary) 58%, var(--c-accent)); -webkit-background-clip: text; background-clip: text; -webkit-text-fill-color: transparent;'
    case 'neon': return 'color: var(--c-primary); text-shadow: 0 0 16px color-mix(in srgb, var(--c-primary) 55%, transparent);'
    case 'emboss': return 'text-shadow: 0 1px 0 color-mix(in srgb, var(--c-bg) 65%, #000), 0 -1px 0 color-mix(in srgb, var(--c-text) 18%, transparent);'
    case 'stamp': return 'display: inline-block; padding: .08em .4em; border: 2px solid var(--c-primary); color: var(--c-primary); letter-spacing: .08em; text-transform: uppercase; transform: rotate(-1.5deg);'
    default: return 'color: var(--c-text-strong);'
  }
}

function cardMaterial (value) {
  switch (value) {
    case 'glass':
      return 'background: color-mix(in srgb, var(--c-surface) 62%, transparent) !important; backdrop-filter: blur(14px); border-color: color-mix(in srgb, var(--c-border) 60%, transparent);'
    case 'paper':
      return 'background: var(--c-surface) !important; border-color: color-mix(in srgb, var(--c-border) 70%, transparent);'
    case 'terminal':
      return 'background: var(--c-surface) !important; border-color: var(--c-primary); border-style: solid;'
    case 'ticket':
      return 'border-color: var(--c-border); border-style: dashed;'
    default:
      return 'background: var(--c-surface);'
  }
}

function linkStyle (value) {
  switch (value) {
    case 'glow': return '.blog-shell .blog-post__body a:not(.banksia-locked__button), .blog-shell .blog-hero__links a { text-decoration: none; text-shadow: 0 0 12px color-mix(in srgb, var(--c-primary) 55%, transparent); }'
    case 'highlighter': return '.blog-shell .blog-post__body a:not(.banksia-locked__button) { text-decoration: none; background: linear-gradient(transparent 58%, color-mix(in srgb, var(--c-primary) 32%, transparent) 58%); }'
    case 'bracket': return '.blog-shell .blog-post__body a:not(.banksia-locked__button) { text-decoration: none; padding: 0 .18em; box-shadow: inset 2px 0 0 var(--c-primary), inset -2px 0 0 var(--c-primary); }'
    default: return '.blog-shell .blog-post__body a:not(.banksia-locked__button) { text-decoration: underline; text-underline-offset: .16em; }'
  }
}

function buttonStyle (value) {
  switch (value) {
    case 'outline': return '.blog-shell .blog-claim__button, .blog-shell .blog-more__button, .blog-shell .blog-post__action--primary { background: transparent !important; border: 1px solid var(--c-primary); color: var(--c-primary) !important; }'
    case 'square': return '.blog-shell .blog-claim__button, .blog-shell .blog-more__button, .blog-shell .blog-post__action--primary { border-radius: 0 !important; }'
    case 'ticket': return '.blog-shell .blog-claim__button, .blog-shell .blog-more__button, .blog-shell .blog-post__action--primary { border: 2px dashed var(--c-primary) !important; border-radius: var(--radius-md, 8px) !important; }'
    case 'pill': return '.blog-shell .blog-claim__button, .blog-shell .blog-more__button, .blog-shell .blog-post__action--primary { border-radius: 999px !important; }'
    default: return ''
  }
}

function chipStyle (value) {
  switch (value) {
    case 'square': return '.blog-shell .blog-card__tags li, .blog-shell .blog-post__tags li { border-radius: 2px !important; }'
    case 'stamp': return '.blog-shell .blog-card__tags li, .blog-shell .blog-post__tags li { border: 2px solid var(--c-primary) !important; border-radius: 2px !important; letter-spacing: .06em; text-transform: uppercase; }'
    case 'ticket': return '.blog-shell .blog-card__tags li, .blog-shell .blog-post__tags li { border: 2px dashed var(--c-primary) !important; border-radius: var(--radius-md, 8px) !important; }'
    default: return '.blog-shell .blog-card__tags li, .blog-shell .blog-post__tags li { border-radius: 999px !important; }'
  }
}

function dividerStyle (value) {
  switch (value) {
    case 'dots': return '.blog-shell .blog-section__head { border-bottom: 2px dotted var(--c-primary); }'
    case 'wave': return '.blog-shell .blog-section__head { border-bottom: 0; background: radial-gradient(circle at 4px -2px, transparent 4px, var(--c-primary) 5px, transparent 6px) repeat-x; background-size: 10px 8px; }'
    case 'hex': return '.blog-shell .blog-section__head { border-bottom: 0; background-image: url("/statics/textures/damask.svg"); background-size: 90px 90px; }'
    default: return ''
  }
}

function imageStyle (value) {
  switch (value) {
    case 'rounded': return '.blog-shell .blog-post__body img, .blog-shell .blog-card__media img { border-radius: var(--radius-lg, 14px); }'
    case 'polaroid': return '.blog-shell .blog-post__body img { padding: 6px; border: 1px solid var(--c-border); border-radius: 2px; background: var(--c-surface); box-shadow: 0 6px 18px color-mix(in srgb, var(--c-shadow) 24%, transparent); }'
    case 'stamp': return '.blog-shell .blog-post__body img { border: 2px dashed var(--c-primary); border-radius: 4px; }'
    case 'duotone': return '.blog-shell .blog-post__body img, .blog-shell .blog-card__media img { filter: grayscale(1) contrast(1.08); }'
    default: return ''
  }
}

/** Resolve the blog CSS for a theme. */
export function generateBlogSkinCss (theme) {
  if (!theme) return ''
  const shape = shapeVarsFor(theme)
  const bg = pattern(theme)
  const visual = theme.profile?.visual || {}
  const label = String(theme.name || 'theme').replace(/\*\//g, '')
  return `/* Banksia site skin: ${label} */
:root {
  --skin-radius-card: ${shape['--skin-radius-card'] || '12px'};
  --skin-radius-pill: ${shape['--skin-radius-pill'] || '999px'};
  --skin-border-width: ${shape['--skin-border-width'] || '1px'};
  --skin-border-style: ${shape['--skin-border-style'] || 'solid'};
  --skin-card-shadow: ${shape['--skin-card-shadow'] || '0 6px 18px rgba(0,0,0,.18)'};
}
.blog-shell {
  background-color: var(--c-bg);
  background-image: ${bg.image};
  background-size: ${bg.size};
  color: var(--c-text);
}
.blog-header {
  border-bottom: 1px solid color-mix(in srgb, var(--c-primary) 18%, var(--c-border));
  background: color-mix(in srgb, var(--c-bg) 82%, transparent);
  backdrop-filter: blur(16px);
}
.blog-brand__text strong {
  font-family: var(--font-display);
  letter-spacing: .08em;
  text-transform: uppercase;
  background-image: linear-gradient(92deg, var(--c-text-strong), var(--c-primary) 58%, var(--c-accent));
  -webkit-background-clip: text;
  background-clip: text;
  -webkit-text-fill-color: transparent;
}
.blog-brand__text small, .blog-nav a, .blog-action {
  font-family: var(--font-mono);
  letter-spacing: .06em;
  text-transform: uppercase;
}
.blog-nav a:hover, .blog-nav a.is-active, .blog-action:hover {
  color: var(--c-text-strong);
  border-bottom-color: var(--c-primary);
}
.blog-hero {
  border: 1px solid transparent;
  border-radius: calc(var(--skin-radius-card, 12px) + 4px);
  background:
    linear-gradient(160deg, color-mix(in srgb, var(--c-surface) 88%, transparent), color-mix(in srgb, var(--c-bg) 78%, transparent)) padding-box,
    linear-gradient(120deg, color-mix(in srgb, var(--c-primary) 65%, transparent), transparent 55%, color-mix(in srgb, var(--c-accent) 50%, transparent)) border-box;
  box-shadow: 0 28px 80px -48px color-mix(in srgb, var(--c-primary) 45%, transparent);
}
.blog-hero__cover { opacity: .5; filter: saturate(1.1) contrast(1.03); }
.blog-hero__avatar { ${avatarFrame(theme.profile?.avatarFrame)} }
.blog-hero__title { font-family: var(--font-display); ${nameplate(theme.profile?.nameplate)} }
.blog-hero__handle, .blog-hero__links a {
  border: 1px solid color-mix(in srgb, var(--c-primary) 26%, var(--c-border));
  border-radius: 999px;
  background: color-mix(in srgb, var(--c-bg) 55%, transparent);
}
.blog-card, .blog-post__body blockquote, .blog-state, .blog-claim {
  border: var(--skin-border-width, 1px) var(--skin-border-style, solid) var(--c-border);
  border-radius: var(--skin-radius-card, 12px);
  ${cardMaterial(theme.profile?.card)}
  box-shadow: var(--skin-card-shadow);
}
.blog-card:hover, .blog-card:focus-within {
  transform: translateY(-3px);
  border-color: var(--c-primary);
  box-shadow: 0 20px 50px -30px color-mix(in srgb, var(--c-primary) 45%, transparent);
}
.blog-card__title, .blog-post__title { font-family: var(--font-display); }
.blog-card__title a:hover, .blog-post__title a:hover { color: var(--c-primary); }
.blog-card__media::after { background: linear-gradient(180deg, transparent 52%, color-mix(in srgb, var(--c-bg) 58%, transparent)); }
.blog-card__meta, .blog-post__meta { font-family: var(--font-mono); letter-spacing: .06em; text-transform: uppercase; }
.blog-card__tags li, .blog-post__tags li {
  border: 1px solid color-mix(in srgb, var(--c-primary) 24%, transparent);
  background: color-mix(in srgb, var(--c-primary) 7%, transparent);
  color: var(--c-text-muted);
  font-family: var(--font-mono);
  font-size: .62rem;
}
.blog-section__head { border-bottom: 1px solid color-mix(in srgb, var(--c-primary) 40%, transparent); }
.blog-section__head h2 { color: var(--c-text); letter-spacing: .12em; text-transform: uppercase; }
.blog-post__body h2, .blog-post__body h3 { font-family: var(--font-display); }
.blog-post__body h2::before { content: ""; display: block; width: 34px; height: 3px; margin-bottom: .5rem; border-radius: 2px; background: var(--c-primary); }
.blog-post__cover { border: 1px solid color-mix(in srgb, var(--c-primary) 22%, var(--c-border)); border-radius: var(--skin-radius-card, 12px); }
.blog-progress span { background: linear-gradient(90deg, var(--c-primary), var(--c-accent)); }
.blog-footer { border-top: 1px solid color-mix(in srgb, var(--c-primary) 20%, var(--c-border)); }
.blog-shell :focus-visible { outline: 2px solid var(--c-primary); outline-offset: 3px; }
${linkStyle(visual.link)}
${buttonStyle(visual.button)}
${chipStyle(visual.chip)}
${dividerStyle(visual.divider)}
${imageStyle(visual.image)}
@media (prefers-reduced-motion: reduce) {
  .blog-card, .blog-card__media img, .blog-card__title a { transition: none; }
}
`
}

/** Settings patch for a generated blog skin. */
export function generatedBlogSettings (theme, existing = {}, { width = '', hero = '', heroFocus = '' } = {}) {
  return {
    theme: 'auto',
    mode: theme.mode === 'light' ? 'light' : 'dark',
    width: width || existing.width || 'comfortable',
    hero: hero || existing.hero || 'cover',
    heroFocus: heroFocus || existing.heroFocus || 'center',
    css: generateBlogSkinCss(theme)
  }
}
