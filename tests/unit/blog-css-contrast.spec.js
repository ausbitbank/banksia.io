import { describe, expect, it } from 'vitest'
import { auditBlogCssAccessibility, auditBlogCssContrast, contrastRatio } from '../../src/services/blog/blogCssContrast'

describe('blog CSS contrast audit', () => {
  it('flags white text on a saturated red button', () => {
    const warnings = auditBlogCssContrast('.blog-post__action--primary{color:rgb(255,255,255);background:#ff2d4f}')
    expect(warnings).toHaveLength(1)
    expect(warnings[0].selector).toBe('.blog-post__action--primary')
    expect(warnings[0].ratio).toBeLessThan(4.5)
  })

  it('passes a dark foreground on a light gold background', () => {
    expect(auditBlogCssContrast('.cta{color:#0a0b09;background:#e4ad51}')).toEqual([])
  })

  it('resolves custom properties, including nested ones', () => {
    const warnings = auditBlogCssContrast(`
      :root{--ink:#ffffff;--red:#ff2d4f;--pair:var(--red)}
      .badge{color:var(--ink);background:var(--pair)}
    `)
    expect(warnings).toHaveLength(1)
    expect(warnings[0].selector).toBe('.badge')
  })

  it('ignores gradients, images, transparent and alpha colours', () => {
    expect(auditBlogCssContrast('.hero{color:#fff;background:linear-gradient(#000,#333)}')).toEqual([])
    expect(auditBlogCssContrast('.hero{color:#fff;background:#ff2d4f url(/bg.png)}')).toEqual([])
    expect(auditBlogCssContrast('.hero{color:transparent;background:#ff2d4f}')).toEqual([])
    expect(auditBlogCssContrast('.hero{color:rgb(255 255 255 / 0.6);background:#ff2d4f}')).toEqual([])
  })

  it('handles !important and modern space-separated rgb()', () => {
    const warnings = auditBlogCssContrast('.x{color:rgb(255 255 255)!important;background:#ff2d4f!important}')
    expect(warnings).toHaveLength(1)
  })

  it('reports all low-contrast rules and preserves the selector', () => {
    const warnings = auditBlogCssContrast(`
      .one{color:#fff;background:#ff2d4f}
      .two{color:#0a0b09;background:#e4ad51}
      .three{color:#fff;background:#ff6f00}
    `)
    expect(warnings.map(item => item.selector)).toEqual(['.one', '.three'])
  })

  it('flags the live blog pair of warm white on its red bar', () => {
    const warnings = auditBlogCssContrast('.blog-post__action--primary{color:#f0ece8;background:#e31337}')
    expect(warnings).toHaveLength(1)
    expect(warnings[0].ratio).toBeLessThan(4.5)
  })

  it('reports unresolved variable pairs only when asked', () => {
    const css = '.x{color:var(--fg);background:var(--bg)}'
    expect(auditBlogCssContrast(css)).toEqual([])
    const warnings = auditBlogCssContrast(css, { includeUnresolved: true })
    expect(warnings).toHaveLength(1)
    expect(warnings[0].kind).toBe('unresolved')
    expect(warnings[0].ratio).toBeNull()
  })

  it('calculates the WCAG ratio for known pairs', () => {
    const ratio = contrastRatio({ r: 255, g: 255, b: 255 }, { r: 0, g: 0, b: 0 })
    expect(ratio).toBeCloseTo(21, 0)
  })
})

describe('blog CSS accessibility audit', () => {
  it('flags removed focus rings and hidden structural content', () => {
    const warnings = auditBlogCssAccessibility(`
      button:focus { outline: none; }
      .blog-post { display: none; }
      .blog-main { visibility: hidden; }
    `)
    expect(warnings.map(item => item.reason)).toEqual([
      'removes the focus outline',
      'hides a structural page element',
      'hides a structural page element'
    ])
  })

  it('leaves ordinary decoration and explicit hidden utility classes alone', () => {
    expect(auditBlogCssAccessibility('.hero { color: #fff; } .badge { border: 1px solid red; }')).toEqual([])
    expect(auditBlogCssAccessibility('.hidden { display: none; }')).toEqual([])
  })

  it('warns about fixed overlays and excessive !important', () => {
    const warnings = auditBlogCssAccessibility('.overlay { position: fixed; inset: 0; }')
    expect(warnings[0].reason).toContain('fixed overlay')
    const many = '.x{' + 'color:red!important;'.repeat(31) + '}'
    expect(auditBlogCssAccessibility(many).some(item => item.selector === '(stylesheet)')).toBe(true)
  })
})
