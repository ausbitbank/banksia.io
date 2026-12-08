import { describe, expect, it } from 'vitest'
import { sanitizeRichHtml } from '../../src/utils/safeRichHtml'

describe('sanitizeRichHtml', () => {
  it('keeps normal rich-text markup', () => {
    const clean = sanitizeRichHtml(
      '<p>Hello <strong>world</strong> <a href="https://example.com" title="Example">link</a></p>'
    )

    expect(clean).toContain('<p>Hello')
    expect(clean).toContain('<strong>world</strong>')
    expect(clean).toContain('href="https://example.com"')
    expect(clean).toContain('title="Example"')
    expect(clean).toContain('link</a>')
  })

  it('removes script elements and their contents', () => {
    const clean = sanitizeRichHtml('<p>before</p><script>alert("xss")</script><p>after</p>')

    expect(clean).toContain('<p>before</p>')
    expect(clean).toContain('<p>after</p>')
    expect(clean).not.toMatch(/<script/i)
    expect(clean).not.toContain('alert')
  })

  it('removes inline event handlers from otherwise normal markup', () => {
    const clean = sanitizeRichHtml(
      '<img src="https://example.com/a.png" onerror="alert(1)" onload="alert(2)">' +
      '<p onclick="alert(3)">text</p>'
    )

    expect(clean).toContain('<img')
    expect(clean).toContain('src="https://example.com/a.png"')
    expect(clean).toContain('<p>text</p>')
    expect(clean).not.toMatch(/onerror/i)
    expect(clean).not.toMatch(/onload/i)
    expect(clean).not.toMatch(/onclick/i)
  })

  it('removes iframes with javascript: sources', () => {
    const clean = sanitizeRichHtml(
      '<iframe src="javascript:alert(1)"></iframe><p>kept</p>'
    )

    expect(clean).not.toMatch(/<iframe/i)
    expect(clean).not.toContain('javascript:')
    expect(clean).toContain('<p>kept</p>')
  })

  it('removes iframes from unknown hosts', () => {
    const clean = sanitizeRichHtml(
      '<iframe src="https://evil.example/embed" allowfullscreen></iframe><p>kept</p>'
    )

    expect(clean).not.toMatch(/<iframe/i)
    expect(clean).not.toContain('evil.example')
    expect(clean).toContain('<p>kept</p>')
  })

  it('keeps iframes from allowed https embed hosts', () => {
    const youtube = sanitizeRichHtml(
      '<iframe src="https://www.youtube.com/embed/abc123" allowfullscreen></iframe>'
    )
    const vimeo = sanitizeRichHtml(
      '<iframe src="https://player.vimeo.com/video/123456" allowfullscreen></iframe>'
    )

    expect(youtube).toMatch(/<iframe/i)
    expect(youtube).toContain('https://www.youtube.com/embed/abc123')
    expect(youtube).toContain('allowfullscreen')

    expect(vimeo).toMatch(/<iframe/i)
    expect(vimeo).toContain('https://player.vimeo.com/video/123456')
    expect(vimeo).toContain('allowfullscreen')
  })

  it('removes IPFS frames because the gateway can serve arbitrary HTML', () => {
    const clean = sanitizeRichHtml(
      '<iframe src="https://ipfs.io/ipfs/bafyexample"></iframe><p>kept</p>'
    )

    expect(clean).not.toMatch(/<iframe/i)
    expect(clean).toContain('<p>kept</p>')
  })

  it('keeps IPFS images and direct video files outside the frame path', () => {
    const clean = sanitizeRichHtml(
      '<img src="https://ipfs.io/ipfs/bafyimage">' +
      '<video src="https://ipfs.io/ipfs/bafyvideo" controls></video>'
    )

    expect(clean).toContain('https://ipfs.io/ipfs/bafyimage')
    expect(clean).toContain('<video')
    expect(clean).toContain('https://ipfs.io/ipfs/bafyvideo')
  })

  it('keeps 3Speak audio and DTube players', () => {
    const audio = sanitizeRichHtml(
      '<iframe src="https://audio.3speak.tv/play?id=abc&iframe=1&mode=compact"></iframe>'
    )
    const dtube = sanitizeRichHtml('<iframe src="https://emb.d.tube/#!/v/alice/video"></iframe>')

    expect(audio).toContain('<iframe')
    expect(audio).toContain('https://audio.3speak.tv/play')
    expect(dtube).toContain('<iframe')
    expect(dtube).toContain('https://emb.d.tube/')
  })

  it('sandboxes an allowed embed and locks its referrer', () => {
    const clean = sanitizeRichHtml(
      '<iframe src="https://www.youtube.com/embed/abc123"></iframe>'
    )

    expect(clean).toContain('sandbox="allow-scripts allow-same-origin allow-presentation allow-popups"')
    expect(clean).toContain('referrerpolicy="strict-origin-when-cross-origin"')
    expect(clean).toContain('loading="lazy"')
  })

  it('drops renderer-only data attributes from community metadata', () => {
    const clean = sanitizeRichHtml(
      '<a href="https://example.com" data-embed-src="https://evil.example/x">x</a>'
    )

    expect(clean).not.toContain('data-embed-src')
    expect(clean).not.toContain('evil.example')
  })

  it.each([
    '<math><mtext><table><mglyph><style><!--</style><img title="--><img src=x onerror=alert(1)>">',
    '<svg><p><style><a id="</style><img src=x onerror=alert(1)>">',
    '<noscript><p title="</noscript><img src=x onerror=alert(1)>">',
    '<form><math><mtext></form><form><mglyph><style></math><img src onerror=alert(1)>'
  ])('neutralises mXSS payload %#', (payload) => {
    const clean = sanitizeRichHtml(payload).toLowerCase()

    expect(clean).not.toContain('onerror')
    expect(clean).not.toContain('<script')
  })

  it('returns an empty string for empty or non-string input', () => {
    expect(sanitizeRichHtml('')).toBe('')
    expect(sanitizeRichHtml(null)).toBe('')
    expect(sanitizeRichHtml(undefined)).toBe('')
    expect(sanitizeRichHtml(42)).toBe('')
  })
})
