import { beforeEach, describe, expect, it } from 'vitest'
import {
  addHighlight,
  applyHighlights,
  clearHighlights,
  clearRenderedHighlights,
  findRenderedHighlight,
  highlightState,
  highlightsFor,
  removeHighlight,
  selectionOffsets,
  setHighlightScope,
  textOffset,
  wrapRange
} from '../../src/services/highlights'

function body (html = '<p>Hello <strong>brave</strong> new world</p>') {
  const root = document.createElement('div')
  root.innerHTML = html
  document.body.appendChild(root)
  return root
}

describe('local highlights', () => {
  beforeEach(() => {
    localStorage.clear()
    document.body.innerHTML = ''
    highlightState.scope = ''
    highlightState.items = []
  })

  it('stores highlights per post and removes them', () => {
    const postKey = 'alice/hello-world'
    const record = addHighlight(postKey, { text: 'brave', start: 6, end: 11 })
    expect(record).toMatchObject({ text: 'brave', start: 6, end: 11 })
    expect(highlightsFor(postKey)).toHaveLength(1)

    expect(removeHighlight(postKey, record.id)).toBe(true)
    expect(highlightsFor(postKey)).toEqual([])
  })

  it('keeps highlights scoped to one post', () => {
    addHighlight('alice/one', { text: 'Hello', start: 0, end: 5 })
    expect(highlightsFor('bob/two')).toEqual([])
    expect(highlightsFor('alice/one')).toHaveLength(1)
  })

  it('clears all highlights for a post', () => {
    addHighlight('alice/one', { text: 'Hello', start: 0, end: 5 })
    clearHighlights('alice/one')
    expect(highlightsFor('alice/one')).toEqual([])
  })

  it('measures text offsets and wraps a selected range', () => {
    const root = body()
    const first = root.querySelector('p').firstChild
    expect(textOffset(root, first, 2)).toBe(2)
    expect(wrapRange(root, 6, 11, 'h1')).toBe(1)
    const mark = findRenderedHighlight(root, 'h1')
    expect(mark).not.toBeNull()
    expect(mark.textContent).toBe('brave')
  })

  it('resolves a selection inside the body', () => {
    const root = body()
    const p = root.querySelector('p')
    const range = document.createRange()
    range.setStart(p.firstChild, 0)
    range.setEnd(p.firstChild, 5)
    const selection = {
      isCollapsed: false,
      rangeCount: 1,
      getRangeAt: () => range,
      toString: () => 'Hello'
    }
    expect(selectionOffsets(root, selection)).toMatchObject({ start: 0, end: 5, text: 'Hello' })
  })

  it('re-applies stored highlights after a re-render', () => {
    const root = body()
    const item = {
      id: 'h2',
      text: 'new world',
      start: 12,
      end: 21,
      createdAt: 1
    }
    expect(applyHighlights(root, [item])).toBe(1)
    expect(findRenderedHighlight(root, 'h2')).not.toBeNull()

    clearRenderedHighlights(root)
    expect(findRenderedHighlight(root, 'h2')).toBeNull()
    expect(root.textContent).toBe('Hello brave new world')
  })

  it('falls back to text search when an offset no longer matches', () => {
    const root = body()
    const applied = applyHighlights(root, [{ id: 'h3', text: 'brave', start: 0, end: 5, createdAt: 1 }])
    expect(applied).toBe(1)
    expect(findRenderedHighlight(root, 'h3').textContent).toBe('brave')
  })

  it('finds a highlight id containing selector characters without interpolating it', () => {
    const root = body()
    const mark = document.createElement('mark')
    mark.className = 'reader-highlight'
    mark.setAttribute('data-highlight-id', 'bad"\\]')
    root.appendChild(mark)
    expect(findRenderedHighlight(root, 'bad"\\]')).toBe(mark)
    expect(findRenderedHighlight(root, 'missing')).toBeNull()
  })

  it('reloads a persisted scope after the state is reset', () => {
    addHighlight('alice/one', { text: 'Hello', start: 0, end: 5 })
    highlightState.scope = ''
    highlightState.items = []
    setHighlightScope('alice/one')
    expect(highlightState.items).toHaveLength(1)
  })
})
