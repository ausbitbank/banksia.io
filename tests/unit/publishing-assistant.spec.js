import { describe, expect, it } from 'vitest'
import {
  applySuggestion,
  buildPublishReadiness,
  evaluateDraft,
  normalizeSuggestedTag,
  suggestClipStudio,
  suggestExcerpt,
  suggestTags
} from 'src/services/publishing/publishingAssistant'

function checkById (result, id) {
  return result.checks.find(check => check.id === id)
}

const GOOD_TITLE = 'A Local-First Publishing Checklist for Hive'
const GOOD_BODY = [
  '## Local-first publishing',
  '',
  'Publishing should stay on your device until you decide otherwise. This short guide walks through a calm preflight checklist, from titles and excerpts to tags and beneficiaries.',
  '',
  '![A desk with a notebook and laptop](https://images.example.com/desk.jpg)',
  '',
  '## Links and media',
  '',
  'Read [the documentation](https://docs.example.com/guide) for the full list of checks. Keep every link explicit and share it with #hive readers.',
  '',
  '> Good writing is clear, honest, and easy to verify.',
  '',
  '![A chart showing publishing readiness](https://images.example.com/chart.png)',
  '',
  '## Final checks',
  '',
  '- Add one to five lowercase tags.',
  '- Keep the excerpt under 160 characters.',
  '- Confirm beneficiary shares add up to 100%.'
].join('\n')

const GOOD_DRAFT = {
  title: GOOD_TITLE,
  body: GOOD_BODY,
  description: 'A practical preflight checklist for local-first publishing on Hive, with excerpts, clips and metadata suggestions.',
  tags: ['hive', 'writing'],
  community: 'hive-123456',
  coverImage: 'https://images.example.com/desk.jpg',
  beneficiaries: [
    { account: 'alice', weight: 1000 },
    { account: 'bob', weight: 500 }
  ],
  metadata: { ai_tools: { grammar: false } },
  payout: '10.000 HBD'
}

describe('evaluateDraft', () => {
  it('handles empty and malformed drafts without crashing', () => {
    for (const input of [{}, null, undefined, 'not a draft']) {
      expect(() => evaluateDraft(input)).not.toThrow()
    }
    const empty = evaluateDraft({})
    expect(empty.score).toBeGreaterThanOrEqual(0)
    expect(empty.score).toBeLessThan(100)
    expect(empty.checks.map(check => check.id)).toEqual(expect.arrayContaining([
      'title', 'body', 'excerpt', 'tags', 'coverImage', 'links', 'headings',
      'images', 'aiDisclosure', 'beneficiaries', 'payout', 'community'
    ]))
    expect(checkById(empty, 'title').status).toBe('fail')
    expect(checkById(empty, 'body').status).toBe('fail')
    expect(empty.metrics).toEqual({
      wordCount: 0,
      readingMinutes: 0,
      characterCount: 0,
      linkCount: 0,
      imageCount: 0,
      headingCount: 0,
      quoteCount: 0,
      hashtags: [],
      titleLength: 0,
      excerptLength: 0
    })
    expect(empty.clips).toEqual([])
    expect(empty.suggestions).toEqual([])
  })

  it('passes a complete draft and reports honest metrics and suggestions', () => {
    const result = evaluateDraft(GOOD_DRAFT)
    expect(result.checks.filter(check => check.status !== 'pass')).toEqual([])
    expect(result.score).toBe(100)
    expect(result.metrics.wordCount).toBeGreaterThan(50)
    expect(result.metrics.readingMinutes).toBe(1)
    expect(result.metrics.characterCount).toBe(GOOD_BODY.length)
    expect(result.metrics.linkCount).toBe(1)
    expect(result.metrics.imageCount).toBe(2)
    expect(result.metrics.headingCount).toBe(3)
    expect(result.metrics.quoteCount).toBe(1)
    expect(result.metrics.hashtags).toContain('hive')
    expect(result.metrics.titleLength).toBe(GOOD_TITLE.length)
    expect(result.metrics.excerptLength).toBe(GOOD_DRAFT.description.length)

    const excerpt = result.suggestions.find(item => item.id === 'excerpt')
    expect(excerpt).toMatchObject({ applyPath: 'description' })
    expect(excerpt.value.length).toBeGreaterThan(0)
    expect(result.suggestions.find(item => item.id === 'tags')).toMatchObject({ applyPath: 'tags' })
  })

  it('returns warnings, not failures, for soft issues', () => {
    const warnDraft = {
      title: 'A reasonably sized title for the draft',
      body: 'This is a plain paragraph with enough words to avoid the short body warning. '.repeat(4),
      description: 'x'.repeat(180),
      tags: ['hive', 'writing', 'local', 'first', 'notes', 'extra'],
      coverImage: 'http://images.example.com/cover.jpg',
      beneficiaries: [
        { account: 'alice', weight: 6000 },
        { account: 'bob', weight: 6000 }
      ],
      metadata: { ai_generated: true }
    }
    const result = evaluateDraft(warnDraft)

    expect(result.checks.filter(check => check.status === 'fail')).toEqual([])
    expect(checkById(result, 'excerpt').status).toBe('warn')
    expect(checkById(result, 'tags').status).toBe('warn')
    expect(checkById(result, 'coverImage').status).toBe('warn')
    expect(checkById(result, 'aiDisclosure').status).toBe('warn')
    expect(checkById(result, 'beneficiaries').status).toBe('warn')
    expect(checkById(result, 'beneficiaries').message).toContain('above 100%')
    expect(checkById(result, 'payout').status).toBe('pass')
    expect(checkById(result, 'community').status).toBe('pass')

    const readiness = buildPublishReadiness({ draft: warnDraft })
    expect(readiness.status).toBe('warn')
    expect(readiness.counts.fail).toBe(0)
    expect(readiness.counts.warn).toBeGreaterThan(0)
  })

  it('fails unsafe links, invalid tags, oversized titles and unsafe covers', () => {
    const result = evaluateDraft({
      title: 'x'.repeat(260),
      body: 'Short body with [bad](javascript:alert(1)) and [data](data:text/html,hi) and ![pic](data:image/png;base64,abc).',
      tags: ['Bad Tag', 'ok'],
      coverImage: 'javascript:alert(1)'
    })

    expect(checkById(result, 'title').status).toBe('fail')
    expect(checkById(result, 'links').status).toBe('fail')
    expect(checkById(result, 'links').message).toMatch(/unsafe/i)
    expect(checkById(result, 'tags').status).toBe('fail')
    expect(checkById(result, 'coverImage').status).toBe('fail')

    const readiness = buildPublishReadiness({ draft: result })
    expect(readiness.status).toBe('fail')
    expect(readiness.counts.fail).toBeGreaterThan(0)
    expect(readiness.counts.pass + readiness.counts.warn + readiness.counts.fail).toBe(readiness.checks.length)
  })

  it('flags non-https links as warnings and ignores fenced code', () => {
    const plain = evaluateDraft({
      title: 'A sufficiently long title for the link test',
      body: 'word '.repeat(50) + ' [plain](http://example.com)',
      tags: ['hive']
    })
    expect(checkById(plain, 'links').status).toBe('warn')

    const fenced = evaluateDraft({
      title: 'A sufficiently long title for the link test',
      body: 'word '.repeat(50) + '\n\n```js\nconst x = "[bad](javascript:alert(1))"\n```',
      tags: ['hive']
    })
    expect(checkById(fenced, 'links').status).toBe('pass')
  })

  it('warns about H1 headings and missing image alt text without blocking', () => {
    const result = evaluateDraft({
      title: 'A sufficiently long title for the heading test',
      body: '# Top heading\n\n![](https://images.example.com/pic.png)\n\n' + 'word '.repeat(50),
      tags: ['hive']
    })
    expect(checkById(result, 'headings').status).toBe('warn')
    expect(checkById(result, 'images').status).toBe('warn')
    expect(checkById(result, 'headings').fix).toBeTruthy()
    expect(checkById(result, 'images').fix).toBeTruthy()
  })

  it('checks AI disclosure using existing metadata helpers', () => {
    const missing = evaluateDraft({
      title: 'A sufficiently long title for AI checks',
      body: 'word '.repeat(60),
      tags: ['hive'],
      metadata: { ai_generated: true }
    })
    expect(checkById(missing, 'aiDisclosure').status).toBe('warn')

    const disclosed = evaluateDraft({
      title: 'A sufficiently long title for AI checks',
      body: 'word '.repeat(60),
      tags: ['hive'],
      metadata: { ai_generated: true, ai_disclosure: 'ai' }
    })
    expect(checkById(disclosed, 'aiDisclosure').status).toBe('pass')

    const tools = evaluateDraft({
      title: 'A sufficiently long title for AI checks',
      body: 'word '.repeat(60),
      tags: ['hive'],
      aiTools: { translation: true }
    })
    expect(checkById(tools, 'aiDisclosure').status).toBe('pass')
  })

  it('warns about beneficiary validity and share totals without blocking', () => {
    const invalid = evaluateDraft({
      title: 'A sufficiently long title for beneficiary checks',
      body: 'word '.repeat(60),
      tags: ['hive'],
      beneficiaries: [
        { account: 'Bad!', weight: 500 },
        { account: 'alice', weight: 12000 }
      ]
    })
    const invalidCheck = checkById(invalid, 'beneficiaries')
    expect(invalidCheck.status).toBe('warn')
    expect(invalidCheck.message).toMatch(/invalid/i)
    expect(invalidCheck.message).toMatch(/above 100%/)
    expect(invalidCheck.fix).toBeTruthy()

    const sumOverride = evaluateDraft({
      title: 'A sufficiently long title for beneficiary checks',
      body: 'word '.repeat(60),
      tags: ['hive'],
      beneficiaries: [{ account: 'alice', weight: 5000 }],
      beneficiariesSum: 15000
    })
    expect(checkById(sumOverride, 'beneficiaries').status).toBe('warn')
    expect(checkById(sumOverride, 'beneficiaries').message).toContain('150%')

    const valid = evaluateDraft({
      title: 'A sufficiently long title for beneficiary checks',
      body: 'word '.repeat(60),
      tags: ['hive'],
      beneficiaries: [
        { account: 'alice', weight: 5000 },
        { account: 'bob', weight: 2500 }
      ]
    })
    expect(checkById(valid, 'beneficiaries').status).toBe('pass')
  })

  it('warns when cross-posting has no community or an invalid community ID', () => {
    const missing = evaluateDraft({
      title: 'A sufficiently long title for community checks',
      body: 'word '.repeat(60),
      tags: ['hive'],
      crossPost: true
    })
    expect(checkById(missing, 'community').status).toBe('warn')

    const invalid = evaluateDraft({
      title: 'A sufficiently long title for community checks',
      body: 'word '.repeat(60),
      tags: ['hive'],
      community: 'not-a-community'
    })
    expect(checkById(invalid, 'community').status).toBe('warn')

    const valid = evaluateDraft({
      title: 'A sufficiently long title for community checks',
      body: 'word '.repeat(60),
      tags: ['hive'],
      community: 'hive-123456'
    })
    expect(checkById(valid, 'community').status).toBe('pass')
  })

  it('reports reading metrics accurately', () => {
    const body = '## Heading\n\nA [link](https://example.com) and #tag.\n\n> Quote\n\n![Alt](https://example.com/a.png)\n\n' + 'word '.repeat(220)
    const result = evaluateDraft({ title: 'Metrics title long enough', body, description: 'Short excerpt', tags: ['hive'] })
    expect(result.metrics.wordCount).toBeGreaterThanOrEqual(220)
    expect(result.metrics.readingMinutes).toBe(2)
    expect(result.metrics.characterCount).toBe(body.length)
    expect(result.metrics.linkCount).toBe(1)
    expect(result.metrics.imageCount).toBe(1)
    expect(result.metrics.headingCount).toBe(1)
    expect(result.metrics.quoteCount).toBe(1)
    expect(result.metrics.hashtags).toContain('tag')
    expect(result.metrics.titleLength).toBe('Metrics title long enough'.length)
    expect(result.metrics.excerptLength).toBe('Short excerpt'.length)

    const exact = evaluateDraft({ body: 'word '.repeat(220) })
    expect(exact.metrics.wordCount).toBe(220)
    expect(exact.metrics.readingMinutes).toBe(1)
    const over = evaluateDraft({ body: 'word '.repeat(221) })
    expect(over.metrics.wordCount).toBe(221)
    expect(over.metrics.readingMinutes).toBe(2)
  })
})

describe('suggestExcerpt', () => {
  it('picks the first meaningful sentences within the limit', () => {
    expect(suggestExcerpt('First sentence is short. Second sentence adds more detail here. Third sentence is extra.', 45))
      .toBe('First sentence is short.')
    expect(suggestExcerpt('![A photo](https://example.com/a.jpg)\n\nThis is the first real sentence.'))
      .toBe('This is the first real sentence.')
    expect(suggestExcerpt('')).toBe('')
    expect(suggestExcerpt(null)).toBe('')
  })

  it('truncates long text at a word boundary with an ellipsis', () => {
    const excerpt = suggestExcerpt('Alpha beta gamma delta epsilon zeta eta theta iota kappa.', 20)
    expect(excerpt).toBe('Alpha beta gamma…')
    expect(excerpt.length).toBeLessThanOrEqual(20)
  })
})

describe('suggestTags and normalizeSuggestedTag', () => {
  it('extracts deterministic lowercase tags from hashtags, headings, title and body', () => {
    const tags = suggestTags(
      '## Local First Publishing\n\nA guide to #hive tags and writing on Hive. Local-first workflows keep drafts private.',
      'Publishing Assistant Guide',
      []
    )
    expect(tags.length).toBeLessThanOrEqual(5)
    expect(tags[0]).toBe('hive')
    expect(tags).toEqual(expect.arrayContaining(['hive', 'local', 'publishing']))
    expect(tags.every(tag => tag === tag.toLowerCase())).toBe(true)
    expect(tags).not.toContain('and')
    expect(tags).not.toContain('the')
  })

  it('skips existing tags and caps at five', () => {
    const tags = suggestTags(
      '## Hive Writing\n\n#hive #writing tips for publishing on Hive.',
      'Hive Writing Tips',
      ['hive', 'writing']
    )
    expect(tags).not.toContain('hive')
    expect(tags).not.toContain('writing')
    expect(tags.length).toBeLessThanOrEqual(5)
    expect(tags).toContain('tips')

    const many = suggestTags('## Alpha Beta Gamma Delta Epsilon Zeta Eta Theta', '', [])
    expect(many.length).toBeLessThanOrEqual(5)
    expect(many).toEqual(['alpha', 'beta', 'gamma', 'delta', 'epsilon'])
  })

  it('normalizes free text into valid Hive tags', () => {
    expect(normalizeSuggestedTag('  #Local First!  ')).toBe('local-first')
    expect(normalizeSuggestedTag('C++ & Rust')).toBe('c-rust')
    expect(normalizeSuggestedTag('')).toBe('')
    expect(normalizeSuggestedTag('a'.repeat(60)).length).toBeLessThanOrEqual(24)
  })
})

describe('suggestClipStudio', () => {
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

describe('applySuggestion', () => {
  const draft = {
    title: 'Original title',
    body: 'Body text',
    description: 'Old excerpt',
    tags: ['hive'],
    metadata: { description: 'Old excerpt', ai_tools: { grammar: false } },
    rewards: { maxAcceptedPayout: '10.000 HBD' },
    beneficiaries: [{ account: 'alice', weight: 500 }]
  }

  it('applies excerpt and tags suggestions without mutating the original draft', () => {
    const snapshot = JSON.parse(JSON.stringify(draft))
    const excerpt = applySuggestion(draft, {
      id: 'excerpt',
      applyPath: 'description',
      value: 'New excerpt for the post.'
    })
    expect(excerpt).not.toBe(draft)
    expect(excerpt.description).toBe('New excerpt for the post.')
    expect(excerpt.metadata.description).toBe('New excerpt for the post.')
    expect(excerpt.metadata).not.toBe(draft.metadata)
    expect(draft).toEqual(snapshot)

    const tags = applySuggestion(draft, {
      id: 'tags',
      applyPath: 'tags',
      value: ['Writing', 'hive', 'Local First', 'writing']
    })
    expect(tags.tags).toEqual(['hive', 'writing', 'local-first'])
    expect(tags.tags).not.toBe(draft.tags)
    expect(draft).toEqual(snapshot)

    const many = applySuggestion(draft, {
      applyPath: 'tags',
      value: ['a', 'b', 'c', 'd', 'e', 'f']
    })
    expect(many.tags).toEqual(['hive', 'a', 'b', 'c', 'd'])
    expect(draft).toEqual(snapshot)
  })

  it('applies payout and unknown suggestions safely', () => {
    const snapshot = JSON.parse(JSON.stringify(draft))
    const payout = applySuggestion(draft, { applyPath: 'payout', value: '0 HBD' })
    expect(payout.rewards.maxAcceptedPayout).toBe('0 HBD')
    expect(payout.rewards).not.toBe(draft.rewards)
    expect(draft).toEqual(snapshot)

    const unknown = applySuggestion(draft, {})
    expect(unknown).not.toBe(draft)
    expect(unknown).toEqual(draft)
  })
})

describe('buildPublishReadiness', () => {
  it('summarizes pass/warn/fail counts and never returns a blocking publish action', () => {
    const empty = buildPublishReadiness({ draft: {} })
    expect(empty.status).toBe('fail')
    expect(empty.counts.fail).toBeGreaterThan(0)
    expect(empty.counts.pass + empty.counts.warn + empty.counts.fail).toBe(empty.checks.length)

    const good = buildPublishReadiness({ draft: GOOD_DRAFT, now: 1700000000000 })
    expect(good.status).toBe('pass')
    expect(good.score).toBe(100)
    expect(good.counts.fail).toBe(0)
    expect(good.counts.warn).toBe(0)

    const same = buildPublishReadiness({ draft: GOOD_DRAFT, now: 1 })
    expect(same.score).toBe(good.score)
  })
})
