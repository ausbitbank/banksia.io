import { describe, expect, it } from 'vitest'
import {
  BLOG_CSS_PREFIX,
  decodeBlogCss,
  encodeBlogCss,
  isEncodedBlogCss,
  isValidEncodedBlogCss
} from '../../src/services/blog/blogCss'
import { BLOG_MAX_CSS_DECODED } from '../../src/config/blog'

describe('blog CSS compression', () => {
  it('round-trips a large stylesheet', async () => {
    const css = '.blog-shell .card{color:#e4ad51}\n'.repeat(600)
    const stored = await encodeBlogCss(css)
    expect(isEncodedBlogCss(stored)).toBe(true)
    expect(isValidEncodedBlogCss(stored)).toBe(true)
    expect(stored.length).toBeLessThan(8000)
    expect(await decodeBlogCss(stored)).toBe(css)
  })

  it('returns plain CSS unchanged', async () => {
    expect(await decodeBlogCss('.a{color:red}')).toBe('.a{color:red}')
    expect(isEncodedBlogCss('.a{color:red}')).toBe(false)
  })

  it('rejects a malformed payload before decoding', async () => {
    await expect(decodeBlogCss(BLOG_CSS_PREFIX + 'not base64!')).rejects.toThrow()
    await expect(decodeBlogCss(BLOG_CSS_PREFIX + 'AAAA')).rejects.toThrow()
  })

  it('bounds a stylesheet that expands beyond the decoded limit', async () => {
    const stored = await encodeBlogCss('a'.repeat(BLOG_MAX_CSS_DECODED + 1))
    await expect(decodeBlogCss(stored)).rejects.toThrow(/allowed CSS size/)
  })

  it('does not accept an oversized stored payload', async () => {
    const stored = await encodeBlogCss('.a{color:red}')
    const oversized = stored + 'A'.repeat(8000)
    expect(isValidEncodedBlogCss(oversized)).toBe(false)
  })
})
