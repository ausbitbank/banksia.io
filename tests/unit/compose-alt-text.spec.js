import { describe, expect, it } from 'vitest'
import {
  isMissingAlt,
  missingAltImages,
  sanitizeAltText,
  updateImageAlt,
  updateImageAltEverywhere
} from '../../src/services/altText'
import { extractBodyImages } from '../../src/utils/media'

const URL_ONE = 'https://images.hive.blog/DQmPhoto(1).jpg'
const URL_TWO = 'https://images.hive.blog/second.png'

describe('alt text helpers', () => {
  it('treats blank and placeholder alts as missing', () => {
    expect(isMissingAlt('')).toBe(true)
    expect(isMissingAlt('   ')).toBe(true)
    expect(isMissingAlt('image')).toBe(true)
    expect(isMissingAlt('IMAGE')).toBe(true)
    expect(isMissingAlt('A cat on a keyboard')).toBe(false)
  })

  it('finds missing alt text outside code blocks', () => {
    const body = [
      '```md',
      '![](https://images.hive.blog/code.png)',
      '```',
      '![image](' + URL_ONE + ')',
      '![A cat](' + URL_TWO + ')',
      '![](https://images.hive.blog/empty.png)'
    ].join('\n\n')
    expect(missingAltImages(body).map(image => image.url)).toEqual([
      URL_ONE,
      'https://images.hive.blog/empty.png'
    ])
  })

  it('updates Markdown alt text while preserving the URL and title', () => {
    const body = 'Before\n\n![old](' + URL_ONE + ' "A title")\n\nAfter'
    const next = updateImageAlt(body, URL_ONE, 'New description')
    expect(next).toBe('Before\n\n![New description](' + URL_ONE + ' "A title")\n\nAfter')
    expect(extractBodyImages(next)[0].alt).toBe('New description')
    expect(updateImageAlt(body, 'https://images.hive.blog/missing.jpg', 'Nope')).toBe(body)
  })

  it('updates HTML image alt attributes and adds one when absent', () => {
    const withAlt = '<p><img src="' + URL_TWO + '" alt="old" width="100"></p>'
    expect(updateImageAlt(withAlt, URL_TWO, 'Quoted "new" & safe'))
      .toContain('alt="Quoted &quot;new&quot; &amp; safe"')
    const withoutAlt = '<img src="' + URL_TWO + '" width="100" />'
    const next = updateImageAlt(withoutAlt, URL_TWO, 'Fresh alt')
    expect(next).toBe('<img src="' + URL_TWO + '" width="100" alt="Fresh alt" />')
  })

  it('does not edit image examples inside fenced or inline code', () => {
    const fenced = '```md\n![old](' + URL_ONE + ')\n```'
    expect(updateImageAlt(fenced, URL_ONE, 'new')).toBe(fenced)
    const inline = 'Use `![old](' + URL_ONE + ')` as an example'
    expect(updateImageAlt(inline, URL_ONE, 'new')).toBe(inline)
  })

  it('can update duplicate occurrences and sanitises unsafe alt syntax', () => {
    const body = '![old](' + URL_ONE + ')\n\n![old](' + URL_ONE + ')'
    const next = updateImageAltEverywhere(body, URL_ONE, 'line\n[two]')
    expect(next).toBe('![line two](' + URL_ONE + ')\n\n![line two](' + URL_ONE + ')')
    expect(sanitizeAltText('  a\n[b]  c ')).toBe('a b c')
  })
})
