import { describe, expect, it, vi } from 'vitest'
import { createCodePointIndex, markdownCodeRanges, serializeHarperLints } from '../../src/services/grammar/serialize'

function fakeLint ({ message = 'Grammar issue', problem = 'an', start = 0, end = 2, suggestions = [] } = {}) {
  return {
    span: () => ({ start, end, free: vi.fn() }),
    get_problem_text: () => problem,
    suggestions: () => suggestions.map(suggestion => ({
      get_replacement_text: () => suggestion.replacement,
      kind: () => suggestion.kind ?? 0,
      free: vi.fn()
    })),
    message: () => message,
    lint_kind_pretty: () => 'Grammar',
    free: vi.fn()
  }
}

describe('grammar lint serialization', () => {
  it('maps Harper code-point spans to UTF-16 offsets', () => {
    const text = 'Hi 🚀 an test'
    const toCodeUnit = createCodePointIndex(text)
    expect(toCodeUnit(0)).toBe(0)
    expect(toCodeUnit(3)).toBe(3)
    expect(toCodeUnit(4)).toBe(5)
    expect(toCodeUnit(5)).toBe(6)

    const [lint] = serializeHarperLints([
      fakeLint({ problem: 'an', start: 5, end: 7, suggestions: [{ replacement: 'a' }] })
    ], text)
    expect(lint).toMatchObject({
      message: 'Grammar issue',
      kind: 'Grammar',
      problem: 'an',
      start: 6,
      end: 8,
      suggestions: [{ replacement: 'a', kind: 0 }]
    })
  })

  it('skips mentions, tags, URLs and code samples', () => {
    const text = [
      '@someone and #hive are not words to spell-check.',
      'See https://example.com for details.',
      '```',
      'const an = 1',
      '```',
      'Use `an test` in code.'
    ].join('\n')

    const fencedStart = text.indexOf('const an') + 'const '.length
    const inlineStart = text.indexOf('an test')
    const lints = [
      fakeLint({ problem: '@someone', start: 0, end: 8 }),
      fakeLint({ problem: '#hive', start: 13, end: 18 }),
      fakeLint({ problem: 'https://example.com', start: 50, end: 69 }),
      fakeLint({ problem: 'an', start: fencedStart, end: fencedStart + 2 }),
      fakeLint({ problem: 'an', start: inlineStart, end: inlineStart + 2 })
    ]

    expect(serializeHarperLints(lints, text)).toEqual([])
  })

  it('finds fenced and inline code ranges', () => {
    const text = 'Before\n```\ncode\n```\nAfter `inline` end'
    const ranges = markdownCodeRanges(text)
    expect(ranges.length).toBe(2)
    expect(ranges[0]).toEqual([7, 19])
    expect(ranges[1][0]).toBe(text.indexOf('`inline`'))
  })

  it('frees the WASM lint, span and suggestion objects', () => {
    const span = { start: 0, end: 2, free: vi.fn() }
    const suggestion = {
      get_replacement_text: () => 'a',
      kind: () => 0,
      free: vi.fn()
    }
    const lint = {
      span: () => span,
      get_problem_text: () => 'an',
      suggestions: () => [suggestion],
      message: () => 'Use a',
      lint_kind_pretty: () => 'Grammar',
      free: vi.fn()
    }

    serializeHarperLints([lint], 'an test')

    expect(span.free).toHaveBeenCalled()
    expect(suggestion.free).toHaveBeenCalled()
    expect(lint.free).toHaveBeenCalled()
  })
})
