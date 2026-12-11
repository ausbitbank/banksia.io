// Advisory contrast audit for owner-authored blog CSS.
//
// Custom CSS is deliberately powerful: the owner can restyle any blog surface.
// It can also make text unreadable, which is invisible in the settings editor
// until someone opens the live blog. This module looks for the common case — a
// rule that sets both a text colour and a background colour — resolves simple
// custom properties and reports pairs below the WCAG AA 4.5:1 threshold. It is
// a warning, never a save blocker, and it deliberately skips gradients, images,
// alpha colours and values it cannot resolve.

const NAMED_COLORS = {
  white: [255, 255, 255],
  black: [0, 0, 0],
  red: [255, 0, 0],
  green: [0, 128, 0],
  blue: [0, 0, 255],
  gray: [128, 128, 128],
  grey: [128, 128, 128],
  yellow: [255, 255, 0],
  orange: [255, 165, 0],
  purple: [128, 0, 128],
  pink: [255, 192, 203],
  silver: [192, 192, 192],
  maroon: [128, 0, 0],
  navy: [0, 0, 128],
  teal: [0, 128, 128],
  lime: [0, 255, 0],
  aqua: [0, 255, 255],
  cyan: [0, 255, 255],
  fuchsia: [255, 0, 255],
  magenta: [255, 0, 255]
}

function stripComments (css) {
  return String(css || '').replace(/\/\*[\s\S]*?\*\//g, ' ')
}

function parseDeclarations (body) {
  const out = {}
  for (const part of String(body || '').split(';')) {
    const index = part.indexOf(':')
    if (index === -1) continue
    const rawName = part.slice(0, index).trim()
    if (!rawName) continue
    const name = rawName.startsWith('--') ? rawName : rawName.toLowerCase()
    const value = part.slice(index + 1).replace(/!important\s*$/i, '').trim()
    if (!value) continue
    out[name] = value
  }
  return out
}

function extractRules (css) {
  const rules = []
  const pattern = /([^{}]+)\{([^{}]*)\}/g
  let match
  while ((match = pattern.exec(css))) {
    const selector = match[1].trim()
    if (!selector || selector.startsWith('@')) continue
    rules.push({ selector, declarations: parseDeclarations(match[2]) })
  }
  return rules
}

function resolveValue (value, variables, depth = 0) {
  if (depth > 6) return value
  return String(value || '').replace(
    /var\(\s*(--[\w-]+)\s*(?:,\s*([^)]*))?\)/gi,
    (original, name, fallback) => {
      const next = variables.has(name) ? variables.get(name) : fallback
      return next === undefined ? original : resolveValue(next, variables, depth + 1)
    }
  )
}

function rgbFromText (text) {
  const value = String(text).trim().toLowerCase()
  if (!value || value === 'transparent' || value === 'currentcolor' || value === 'inherit') return null
  if (value.includes('url(') || value.includes('gradient(')) return null
  if (NAMED_COLORS[value]) return { ...toRgb(NAMED_COLORS[value]) }

  const hex = value.match(/^#([0-9a-f]{3,8})$/i)
  if (hex) {
    const digits = hex[1]
    if (digits.length === 3 || digits.length === 4) {
      if (digits.length === 4 && digits[3] !== 'f') return null
      return {
        r: parseInt(digits[0] + digits[0], 16),
        g: parseInt(digits[1] + digits[1], 16),
        b: parseInt(digits[2] + digits[2], 16)
      }
    }
    if (digits.length === 6 || digits.length === 8) {
      if (digits.length === 8 && digits.slice(6) !== 'ff') return null
      return {
        r: parseInt(digits.slice(0, 2), 16),
        g: parseInt(digits.slice(2, 4), 16),
        b: parseInt(digits.slice(4, 6), 16)
      }
    }
    return null
  }

  const fn = value.match(/^rgba?\(([^)]+)\)$/i)
  if (fn) {
    const parts = fn[1].replace(/\//g, ' ').split(/[,\s]+/).filter(Boolean)
    if (parts.length < 3) return null
    const channel = part => {
      const clean = String(part).trim()
      const number = clean.endsWith('%') ? Number(clean.slice(0, -1)) * 2.55 : Number(clean)
      return Number.isFinite(number) ? Math.max(0, Math.min(255, Math.round(number))) : null
    }
    const r = channel(parts[0])
    const g = channel(parts[1])
    const b = channel(parts[2])
    if (r === null || g === null || b === null) return null
    if (parts.length >= 4) {
      const alphaText = String(parts[3]).trim()
      const alpha = alphaText.endsWith('%') ? Number(alphaText.slice(0, -1)) / 100 : Number(alphaText)
      if (!Number.isFinite(alpha) || alpha < 1) return null
    }
    return { r, g, b }
  }
  return null
}

function toRgb (values) {
  return { r: values[0], g: values[1], b: values[2] }
}

/** Parse a colour or the first colour token in a background shorthand. */
function parseColor (value) {
  const text = String(value || '')
  if (text.includes('url(') || text.includes('gradient(')) return null
  const direct = rgbFromText(text)
  if (direct) return direct
  for (const token of text.trim().split(/\s+/)) {
    const parsed = rgbFromText(token)
    if (parsed) return parsed
  }
  return null
}

function channel (value) {
  const normalized = value / 255
  return normalized <= 0.03928
    ? normalized / 12.92
    : Math.pow((normalized + 0.055) / 1.055, 2.4)
}

function luminance (color) {
  return 0.2126 * channel(color.r) + 0.7152 * channel(color.g) + 0.0722 * channel(color.b)
}

export function contrastRatio (foreground, background) {
  const first = luminance(foreground)
  const second = luminance(background)
  const light = Math.max(first, second)
  const dark = Math.min(first, second)
  return (light + 0.05) / (dark + 0.05)
}

/**
 * Rules whose text/background pair is below `minRatio`.
 * Each result is `{ selector, foreground, background, ratio }`.
 */
/**
 * Cheap, non-blocking accessibility audit for owner-authored blog CSS.
 *
 * This is deliberately a warning surface, not a gate. It catches the CSS
 * patterns that commonly make a blog unusable: removing every focus ring,
 * hiding the article or shell, zero-sized text and fixed overlays that cover
 * the reading column.
 */
export function auditBlogCssAccessibility (css, { limit = 12 } = {}) {
  const rules = extractRules(stripComments(css))
  const warnings = []
  const structural = /(^|[\s,>+~])(body|html|main|article|\.blog-shell|\.blog-main|\.blog-post|\.blog-card)(?=$|[\s,.#:[>+~])/
  for (const rule of rules) {
    const declarations = rule.declarations
    const selector = rule.selector
    if (declarations.outline && /^(?:none|0)$/i.test(String(declarations.outline).trim())) {
      warnings.push({ selector, reason: 'removes the focus outline' })
    }
    if (declarations['outline-width'] && /^0(?:px)?$/i.test(String(declarations['outline-width']).trim())) {
      warnings.push({ selector, reason: 'sets outline-width to zero' })
    }
    if (structural.test(selector)) {
      if (/^none$/i.test(String(declarations.display || '').trim())) {
        warnings.push({ selector, reason: 'hides a structural page element' })
      }
      if (/^(?:hidden|collapse)$/i.test(String(declarations.visibility || '').trim())) {
        warnings.push({ selector, reason: 'hides a structural page element' })
      }
      if (/^0(?:px|rem|em)?$/i.test(String(declarations['font-size'] || '').trim())) {
        warnings.push({ selector, reason: 'sets text to zero size' })
      }
    }
    if (/^(?:fixed|sticky)$/i.test(String(declarations.position || '').trim()) && /(?:inset|top|bottom|left|right)/.test(Object.keys(declarations).join(' '))) {
      warnings.push({ selector, reason: 'creates a fixed overlay that can cover the reading column' })
    }
  }
  const importantCount = (String(css || '').match(/!important/gi) || []).length
  if (importantCount > 30) {
    warnings.push({ selector: '(stylesheet)', reason: `uses !important ${importantCount} times, which fights the theme` })
  }
  const seen = new Set()
  return warnings.filter(item => {
    const key = item.selector + '\u0000' + item.reason
    if (seen.has(key)) return false
    seen.add(key)
    return true
  }).slice(0, limit)
}

export function auditBlogCssContrast (css, { minRatio = 4.5, limit = 25, includeUnresolved = false } = {}) {
  const rules = extractRules(stripComments(css))
  const variables = new Map()
  for (const rule of rules) {
    for (const [name, value] of Object.entries(rule.declarations)) {
      if (name.startsWith('--')) variables.set(name, value)
    }
  }

  const warnings = []
  const seen = new Set()
  for (const rule of rules) {
    const foreground = rule.declarations.color
    const background = rule.declarations['background-color'] || rule.declarations.background
    if (!foreground || !background) continue
    const fg = parseColor(resolveValue(foreground, variables))
    const bg = parseColor(resolveValue(background, variables))
    const key = rule.selector + '|' + foreground + '|' + background
    if (seen.has(key)) continue
    if (!fg || !bg) {
      if (includeUnresolved) {
        seen.add(key)
        warnings.push({
          selector: rule.selector,
          foreground,
          background,
          ratio: null,
          kind: 'unresolved'
        })
      }
      continue
    }
    const ratio = contrastRatio(fg, bg)
    if (ratio >= minRatio) continue
    seen.add(key)
    warnings.push({
      selector: rule.selector,
      foreground,
      background,
      ratio: Math.round(ratio * 100) / 100,
      kind: 'contrast'
    })
  }
  return warnings.slice(0, limit)
}
