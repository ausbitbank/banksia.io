import { beforeEach, describe, expect, it } from 'vitest'
import { collectHeadings, headingSlug } from '../../src/utils/postHeadings'

describe('post headings', () => {
  beforeEach(() => {
    document.body.innerHTML = ''
  })

  it('slugifies a heading into a stable fragment', () => {
    expect(headingSlug('  Hello, Hive!  ')).toBe('hello-hive')
    expect(headingSlug('Café & Crème')).toBe('cafe-creme')
    expect(headingSlug('---')).toBe('section')
  })

  it('assigns ids and returns level-aware headings in order', () => {
    const root = document.createElement('div')
    root.innerHTML = '<h2>First part</h2><p>text</p><h3>Detail</h3><h2>First part</h2>'
    document.body.appendChild(root)

    const headings = collectHeadings(root)
    expect(headings).toEqual([
      { id: 'post-section-first-part', text: 'First part', level: 2 },
      { id: 'post-section-detail', text: 'Detail', level: 3 },
      { id: 'post-section-first-part-2', text: 'First part', level: 2 }
    ])
    expect([...root.querySelectorAll('h2, h3')].map(node => node.id)).toEqual([
      'post-section-first-part',
      'post-section-detail',
      'post-section-first-part-2'
    ])
  })

  it('keeps an existing unique id and ignores empty headings', () => {
    const root = document.createElement('div')
    root.innerHTML = '<h2 id="custom-anchor">Kept</h2><h2>   </h2><h3>Added</h3>'
    document.body.appendChild(root)

    const headings = collectHeadings(root)
    expect(headings).toEqual([
      { id: 'custom-anchor', text: 'Kept', level: 2 },
      { id: 'post-section-added', text: 'Added', level: 3 }
    ])
  })
})
