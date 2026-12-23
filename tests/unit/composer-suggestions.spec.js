import { describe, expect, it } from 'vitest'
import { suggestClipStudio, suggestTopics } from '../../src/services/composerSuggestions'

describe('topic suggestions', () => {
  it('keeps explicit hashtags first and excludes existing topics', () => {
    const topics = suggestTopics({
      title: '#HiveDev update',
      body: 'A post about #PeakD and building tools.',
      tags: ['peakd'],
      community: 'hive-139531'
    })
    expect(topics[0]).toBe('hivedev')
    expect(topics).not.toContain('peakd')
    expect(topics).not.toContain('hive-139531')
  })

  it('ranks meaningful title words above body words', () => {
    const topics = suggestTopics({
      title: 'Building a photography workflow',
      body: 'The workflow uses photography tools and a small workflow test.',
      tags: [],
      limit: 5
    })
    expect(topics).toContain('building')
    expect(topics).toContain('photography')
    expect(topics).toContain('workflow')
    expect(topics).not.toContain('the')
    expect(topics).not.toContain('small')
  })

  it('respects the requested limit and returns an empty list for noise', () => {
    expect(suggestTopics({ title: 'one two three four', body: 'five six', limit: 2 }).length).toBeLessThanOrEqual(2)
    expect(suggestTopics({ title: '', body: '', tags: [] })).toEqual([])
  })

  it('turns dotted hashtags into Hive-valid tags', () => {
    const topics = suggestTopics({ title: 'Building hive.ausbit.dev #hive.ausbit.dev', body: '' })
    expect(topics).toContain('hive-ausbit-dev')
  })
})

describe('clip studio suggestions', () => {
  it('extracts heading, quote, stat and takeaway clips with offsets into the body', () => {
    const body = [
      '## Getting Started',
      '',
      'In short, local-first drafts stay on your device.',
      '',
      '> Good writing is clear and honest.',
      '',
      'Latency dropped 42% after caching.',
      '',
      'This is the opening sentence of a paragraph that should be a takeaway.'
    ].join('\n')
    const clips = suggestClipStudio(body)
    const kinds = clips.map(clip => clip.kind)
    expect(kinds).toEqual(expect.arrayContaining(['heading', 'quote', 'stat', 'takeaway']))
    expect(clips.every(clip => clip.id && clip.text && Number.isInteger(clip.offset) && clip.offset >= 0)).toBe(true)

    const heading = clips.find(clip => clip.kind === 'heading')
    expect(heading.text).toBe('Getting Started')
    expect(body.slice(heading.offset, heading.offset + heading.text.length)).toBe('Getting Started')

    const quote = clips.find(clip => clip.kind === 'quote')
    expect(quote.text).toBe('Good writing is clear and honest.')
    expect(body.slice(quote.offset).startsWith('Good writing is clear')).toBe(true)

    const stat = clips.find(clip => clip.kind === 'stat')
    expect(stat.text).toBe('Latency dropped 42% after caching.')
    expect(body.slice(stat.offset).startsWith('Latency')).toBe(true)

    const takeaway = clips.find(clip => clip.kind === 'takeaway')
    expect(takeaway.text).toContain('local-first drafts stay on your device')
  })

  it('ignores fenced code and handles empty input', () => {
    expect(suggestClipStudio('')).toEqual([])
    expect(suggestClipStudio(null)).toEqual([])
    expect(suggestClipStudio('```js\n## Heading\n> quote\nconst x = 42%\n```')).toEqual([])
  })
})
