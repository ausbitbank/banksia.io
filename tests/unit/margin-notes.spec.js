import { beforeEach, describe, expect, it, vi } from 'vitest'
import {
  LOCAL_NOTES_STORAGE_KEY,
  MAX_CONTEXT_LENGTH,
  MAX_FRAGMENT_BODY,
  MAX_FRAGMENT_CONTEXT,
  MAX_FRAGMENT_LENGTH,
  MAX_FRAGMENT_QUOTE,
  MAX_LOCAL_NOTES,
  MAX_LOCATE_BODY,
  MAX_NOTE_BODY,
  MAX_QUOTE_LENGTH,
  NOTE_METADATA_KEY,
  addLocalNote,
  attachNoteMetadata,
  buildMarginReplyOperation,
  buildNoteMetadata,
  createNoteAnchor,
  decodeLocalNoteFragment,
  encodeLocalNoteFragment,
  listLocalNotes,
  locateAnchor,
  marginReplyPermlink,
  markResolved,
  parseNoteMetadata,
  parseShareNoteUrl,
  removeLocalNote,
  shareNoteUrl
} from '../../src/services/publishing/marginNotes'

const HASH = 'a'.repeat(64)

function simpleAnchor (overrides = {}) {
  return {
    quote: 'anchored words',
    prefix: 'before ',
    suffix: ' after',
    offset: 7,
    hash: HASH,
    ...overrides
  }
}

describe('createNoteAnchor', () => {
  it('captures the exact quote, context and hash for a UTF-16 range', async () => {
    const body = '😀 Intro text. The quick brown fox jumps over the lazy dog. Outro.'
    const start = body.indexOf('quick brown fox')
    const end = start + 'quick brown fox'.length
    const anchor = await createNoteAnchor({ body, start, end, contextChars: 10 })

    expect(anchor).toEqual({
      quote: 'quick brown fox',
      prefix: body.slice(start - 10, start),
      suffix: body.slice(end, end + 10),
      offset: start,
      hash: expect.stringMatching(/^[0-9a-f]{64}$/)
    })
    expect(await createNoteAnchor({ body, start, end, contextChars: 10 })).toEqual(anchor)
    expect(locateAnchor(body, anchor)).toMatchObject({
      start,
      end,
      quote: 'quick brown fox',
      exact: true
    })
  })

  it('counts offsets in UTF-16 code units around surrogate pairs', async () => {
    const body = '😀😀 target 😀 tail'
    const start = body.indexOf('target')
    const anchor = await createNoteAnchor({ body, start, end: start + 6, contextChars: 3 })

    expect(start).toBe(5)
    expect(anchor.offset).toBe(5)
    expect(anchor.prefix).toBe(body.slice(2, 5))
    expect(locateAnchor(body, anchor)).toMatchObject({ start: 5, end: 11, exact: true })
  })

  it('clamps context length and handles zero context', async () => {
    const body = 'a'.repeat(250) + ' TARGET ' + 'b'.repeat(250)
    const start = body.indexOf('TARGET')
    const clamped = await createNoteAnchor({ body, start, end: start + 6, contextChars: 9999 })
    expect(clamped.prefix).toHaveLength(MAX_CONTEXT_LENGTH)
    expect(clamped.suffix).toHaveLength(MAX_CONTEXT_LENGTH)

    const noContext = await createNoteAnchor({ body, start, end: start + 6, contextChars: 0 })
    expect(noContext.prefix).toBe('')
    expect(noContext.suffix).toBe('')
  })

  it('rejects invalid bodies, ranges and oversized quotes', async () => {
    expect(await createNoteAnchor({ body: '', start: 0, end: 1 })).toBeNull()
    expect(await createNoteAnchor({ body: 'abcdef', start: -1, end: 2 })).toBeNull()
    expect(await createNoteAnchor({ body: 'abcdef', start: 3, end: 3 })).toBeNull()
    expect(await createNoteAnchor({ body: 'abcdef', start: 4, end: 2 })).toBeNull()
    expect(await createNoteAnchor({ body: 'abcdef', start: 0, end: 7 })).toBeNull()
    expect(await createNoteAnchor({ body: 'abcdef', start: 0.5, end: 2 })).toBeNull()
    expect(await createNoteAnchor({ body: 'abcdef', start: '0', end: 2 })).toBeNull()
    expect(await createNoteAnchor({ body: 'abcdef', start: 1, end: Number.NaN })).toBeNull()
    expect(await createNoteAnchor({ body: 'abcdef', start: 0, end: 0 })).toBeNull()
    expect(await createNoteAnchor({ body: 'a'.repeat(MAX_QUOTE_LENGTH + 1), start: 0, end: MAX_QUOTE_LENGTH + 1 })).toBeNull()
  })
})

describe('locateAnchor', () => {
  it('finds an exact quote when edits shift it before the anchor', async () => {
    const body = 'First paragraph.\nSecond paragraph has the target sentence here.\nEnd.'
    const quote = 'the target sentence'
    const start = body.indexOf(quote)
    const anchor = await createNoteAnchor({ body, start, end: start + quote.length, contextChars: 20 })
    const edited = 'New preface inserted at the top.\n\n' + body

    const located = locateAnchor(edited, anchor)
    expect(located).toMatchObject({
      start: edited.indexOf(quote),
      end: edited.indexOf(quote) + quote.length,
      quote,
      exact: true
    })
    expect(located.score).toBeGreaterThanOrEqual(0.78)
  })

  it('chooses the occurrence nearest in context when the quote is duplicated', async () => {
    const phrase = 'shared passage'
    const body = 'alpha ' + phrase + ' omega. ' + 'filler '.repeat(12) + 'beta ' + phrase + ' delta.'
    const firstStart = body.indexOf(phrase)
    const secondStart = body.lastIndexOf(phrase)
    const firstAnchor = await createNoteAnchor({
      body,
      start: firstStart,
      end: firstStart + phrase.length,
      contextChars: 8
    })
    const secondAnchor = await createNoteAnchor({
      body,
      start: secondStart,
      end: secondStart + phrase.length,
      contextChars: 8
    })

    expect(locateAnchor(body, firstAnchor)).toMatchObject({ start: firstStart, exact: true })
    expect(locateAnchor(body, secondAnchor)).toMatchObject({ start: secondStart, exact: true })

    const edited = 'preface '.repeat(5) + body
    expect(locateAnchor(edited, secondAnchor)).toMatchObject({
      start: edited.lastIndexOf(phrase),
      exact: true
    })
  })

  it('matches normalized whitespace and case when the exact quote changed', async () => {
    const body = 'Intro: Alpha beta gamma. Outro.'
    const quote = 'Alpha beta gamma'
    const start = body.indexOf(quote)
    const anchor = await createNoteAnchor({ body, start, end: start + quote.length, contextChars: 7 })
    const edited = 'Intro:   ALPHA\nbeta \t GAMMA. Outro.'

    const located = locateAnchor(edited, anchor)
    expect(located).not.toBeNull()
    expect(located.exact).toBe(false)
    expect(located.quote).toBe('ALPHA\nbeta \t GAMMA')
    expect(located.start).toBe(edited.indexOf('ALPHA'))
    expect(located.end).toBe(edited.indexOf('GAMMA') + 'GAMMA'.length)
    expect(located.score).toBeGreaterThan(0.35)
  })

  it('fuzzily relocates an edited quote using its surrounding context', async () => {
    const body = 'Before TARGET_XYZ after'
    const start = body.indexOf('TARGET_XYZ')
    const anchor = await createNoteAnchor({ body, start, end: start + 'TARGET_XYZ'.length })
    const edited = 'Before TARGET_ABC after'
    const expectedStart = edited.indexOf('TARGET_ABC')

    const located = locateAnchor(edited, anchor)
    expect(located).not.toBeNull()
    expect(located.exact).toBe(false)
    expect(located.start).toBe(expectedStart)
    expect(located.end).toBe(expectedStart + 'TARGET_ABC'.length)
    expect(located.quote).toBe('TARGET_ABC')
    expect(located.score).toBeGreaterThan(0.2)
    expect(located.score).toBeLessThan(0.48)
  })

  it('returns null when the quote and its context were removed', async () => {
    const body = 'Before TARGET_XYZ after'
    const start = body.indexOf('TARGET_XYZ')
    const anchor = await createNoteAnchor({ body, start, end: start + 'TARGET_XYZ'.length })

    expect(locateAnchor('Before  after', anchor)).toBeNull()
    expect(locateAnchor('Beforeafter', anchor)).toBeNull()
    expect(locateAnchor('Completely unrelated sentence.', anchor)).toBeNull()
  })

  it('handles missing hash and rejects malformed anchors or oversized bodies', async () => {
    const body = 'Alpha beta gamma'
    const legacy = { quote: 'beta', prefix: 'Alpha ', suffix: ' gamma', offset: 6 }
    expect(locateAnchor(body, legacy)).toMatchObject({ start: 6, end: 10, quote: 'beta', exact: true })

    expect(locateAnchor(body, null)).toBeNull()
    expect(locateAnchor(body, { ...simpleAnchor(), quote: '' })).toBeNull()
    expect(locateAnchor(body, { ...simpleAnchor(), quote: '   ' })).toBeNull()
    expect(locateAnchor(body, { ...simpleAnchor(), quote: 123 })).toBeNull()
    expect(locateAnchor(body, { ...simpleAnchor(), offset: -1 })).toBeNull()
    expect(locateAnchor(body, { ...simpleAnchor(), offset: 1.5 })).toBeNull()
    expect(locateAnchor(body, { ...simpleAnchor(), hash: 'not-a-hash' })).toBeNull()
    expect(locateAnchor(body, { ...simpleAnchor(), prefix: 'x'.repeat(MAX_CONTEXT_LENGTH + 1) })).toBeNull()
    expect(locateAnchor(null, simpleAnchor())).toBeNull()
    expect(locateAnchor('', simpleAnchor())).toBeNull()
    expect(locateAnchor('a'.repeat(MAX_LOCATE_BODY + 1), { quote: 'a', prefix: '', suffix: '', offset: 0 })).toBeNull()
  })
})

describe('note metadata', () => {
  it('builds normalized metadata and attaches it without dropping existing keys', async () => {
    const anchor = await createNoteAnchor({ body: 'Hello anchored world.', start: 6, end: 14 })
    const meta = buildNoteMetadata({
      anchor,
      post: { author: '@Alice', permlink: 'My-Post' }
    })

    expect(meta).toEqual({
      v: 1,
      post: { author: 'alice', permlink: 'my-post' },
      anchor: {
        quote: anchor.quote,
        prefix: anchor.prefix,
        suffix: anchor.suffix,
        offset: anchor.offset,
        hash: anchor.hash
      }
    })

    const attachedObject = attachNoteMetadata({ app: 'banksia.io', tags: ['notes'] }, meta)
    const parsed = JSON.parse(attachedObject)
    expect(parsed.app).toBe('banksia.io')
    expect(parsed.tags).toEqual(['notes'])
    expect(parsed[NOTE_METADATA_KEY]).toEqual(meta)
    expect(parseNoteMetadata(attachedObject)).toEqual(meta)

    const attachedString = attachNoteMetadata('{"app":"banksia.io","format":"markdown"}', meta)
    expect(JSON.parse(attachedString)).toMatchObject({
      app: 'banksia.io',
      format: 'markdown',
      [NOTE_METADATA_KEY]: meta
    })

    const repaired = attachNoteMetadata('{broken json', meta)
    expect(parseNoteMetadata(repaired)).toEqual(meta)
    const attachedAnchorOnly = attachNoteMetadata({}, { anchor, post: { author: 'alice', permlink: 'my-post' } })
    expect(parseNoteMetadata(attachedAnchorOnly)).toEqual(meta)
  })

  it('rejects absent, malformed, oversized and loosely shaped metadata', async () => {
    const anchor = await createNoteAnchor({ body: 'Hello anchored world.', start: 6, end: 14 })
    const meta = buildNoteMetadata({ anchor, post: { author: 'alice', permlink: 'my-post' } })

    expect(parseNoteMetadata(null)).toBeNull()
    expect(parseNoteMetadata(undefined)).toBeNull()
    expect(parseNoteMetadata('')).toBeNull()
    expect(parseNoteMetadata('[]')).toBeNull()
    expect(parseNoteMetadata('{not json')).toBeNull()
    expect(parseNoteMetadata('{}')).toBeNull()
    expect(parseNoteMetadata({ [NOTE_METADATA_KEY]: 'nope' })).toBeNull()
    expect(parseNoteMetadata({ [NOTE_METADATA_KEY]: { ...meta, extra: true } })).toBeNull()
    expect(parseNoteMetadata({ [NOTE_METADATA_KEY]: { ...meta, v: 0 } })).toBeNull()
    expect(parseNoteMetadata({ [NOTE_METADATA_KEY]: { ...meta, v: 999 } })).toBeNull()
    expect(parseNoteMetadata({ [NOTE_METADATA_KEY]: { ...meta, post: { ...meta.post, extra: true } } })).toBeNull()
    expect(parseNoteMetadata({ [NOTE_METADATA_KEY]: { ...meta, post: { author: 'alice' } } })).toBeNull()
    expect(parseNoteMetadata({ [NOTE_METADATA_KEY]: { ...meta, anchor: { ...meta.anchor, hash: 'abc' } } })).toBeNull()
    expect(parseNoteMetadata({ [NOTE_METADATA_KEY]: { ...meta, anchor: { ...meta.anchor, offset: -1 } } })).toBeNull()
    expect(parseNoteMetadata({ [NOTE_METADATA_KEY]: { ...meta, anchor: { ...meta.anchor, quote: ' ' } } })).toBeNull()
    expect(parseNoteMetadata({
      [NOTE_METADATA_KEY]: { ...meta, anchor: { ...meta.anchor, prefix: 'x'.repeat(MAX_CONTEXT_LENGTH + 1) } }
    })).toBeNull()
    expect(parseNoteMetadata({ [NOTE_METADATA_KEY]: meta, padding: 'x'.repeat(9000) })).toBeNull()
    expect(parseNoteMetadata(JSON.stringify({ [NOTE_METADATA_KEY]: meta, padding: 'x'.repeat(9000) }))).toBeNull()
  })

  it('returns null from builders and attach when inputs are invalid or too large', async () => {
    const anchor = await createNoteAnchor({ body: 'Hello anchored world.', start: 6, end: 14 })
    expect(buildNoteMetadata({ anchor: { ...anchor, hash: '' }, post: { author: 'alice', permlink: 'post' } })).toBeNull()
    expect(buildNoteMetadata({ anchor, post: { author: 'alice', permlink: 'bad permlink!' } })).toBeNull()
    expect(buildNoteMetadata({ anchor, post: { author: 'alice', permlink: 'post' }, version: 0 })).toBeNull()
    expect(buildNoteMetadata({ anchor, post: { author: 'alice', permlink: 'post' }, version: 999 })).toBeNull()

    const meta = buildNoteMetadata({ anchor, post: { author: 'alice', permlink: 'post' } })
    expect(attachNoteMetadata({}, { ...meta, v: 999 })).toBeNull()
    expect(attachNoteMetadata({}, { ...meta, v: 0 })).toBeNull()
    expect(attachNoteMetadata({}, { anchor: { ...anchor, quote: '' }, post: meta.post })).toBeNull()
    expect(attachNoteMetadata({ big: 'x'.repeat(9000) }, meta)).toBeNull()
  })
})

describe('margin reply operation', () => {
  it('builds a posting-auth comment operation with strict note metadata', async () => {
    const anchor = await createNoteAnchor({
      body: 'Before anchored words after.',
      start: 'Before '.length,
      end: 'Before anchored words'.length
    })
    const op = buildMarginReplyOperation({
      account: '@Alice',
      parentAuthor: '@Bob',
      parentPermlink: 'My-Post',
      body: '  My margin note.  ',
      anchor,
      tags: ['Banksia', 'Margin Notes', 'banksia', 42],
      jsonMetadataExtra: {
        app: 'untrusted',
        custom: { keep: true },
        [NOTE_METADATA_KEY]: 'should be replaced'
      }
    })

    expect(Array.isArray(op)).toBe(true)
    expect(op).toHaveLength(3)
    expect(op[0]).toBe('alice')
    expect(op[1]).toBe('posting')

    const [name, data] = op[2]
    expect(name).toBe('comment')
    expect(data.parent_author).toBe('bob')
    expect(data.parent_permlink).toBe('my-post')
    expect(data.author).toBe('alice')
    expect(data.body).toBe('My margin note.')
    expect(data.title).toBe('')
    expect(data.permlink).toMatch(/^re-my-post-[a-z0-9-]+-[0-9a-f]{10}$/)
    expect(data.permlink.length).toBeLessThanOrEqual(256)
    expect(data.comment_options).toMatchObject({
      author: 'alice',
      permlink: data.permlink,
      max_accepted_payout: '100000.000 HBD',
      percent_hbd: 10000,
      allow_votes: true,
      allow_curation_rewards: true,
      extensions: []
    })

    const metadata = JSON.parse(data.json_metadata)
    expect(metadata.app).toBe('banksia.io')
    expect(metadata.format).toBe('markdown')
    expect(metadata.custom).toEqual({ keep: true })
    expect(metadata.tags).toEqual(['banksia', 'margin-notes'])
    expect(JSON.parse(data.json_metadata)[NOTE_METADATA_KEY]).toBeTruthy()
    expect(parseNoteMetadata(data.json_metadata)).toEqual({
      v: 1,
      post: { author: 'bob', permlink: 'my-post' },
      anchor
    })
  })

  it('produces deterministic permlinks that differ by body, anchor or parent', async () => {
    const anchor = await createNoteAnchor({ body: 'Before anchored words after.', start: 7, end: 21 })
    const base = {
      account: 'alice',
      parentAuthor: 'bob',
      parentPermlink: 'my-post',
      body: 'first note',
      anchor
    }
    const first = buildMarginReplyOperation(base)
    const repeated = buildMarginReplyOperation(base)
    const otherBody = buildMarginReplyOperation({ ...base, body: 'second note' })
    const otherParent = buildMarginReplyOperation({ ...base, parentPermlink: 'other-post' })

    expect(repeated[2][1].permlink).toBe(first[2][1].permlink)
    expect(otherBody[2][1].permlink).not.toBe(first[2][1].permlink)
    expect(otherParent[2][1].permlink).not.toBe(first[2][1].permlink)
    expect(otherParent[2][1].parent_permlink).toBe('other-post')
    expect(marginReplyPermlink(base)).toBe(first[2][1].permlink)
  })

  it('rejects missing or invalid operation fields', async () => {
    const anchor = await createNoteAnchor({ body: 'Before anchored words after.', start: 7, end: 21 })
    const base = {
      account: 'alice',
      parentAuthor: 'bob',
      parentPermlink: 'my-post',
      body: 'note',
      anchor
    }
    expect(buildMarginReplyOperation({ ...base, account: '' })).toBeNull()
    expect(buildMarginReplyOperation({ ...base, account: 'not a valid account' })).toBeNull()
    expect(buildMarginReplyOperation({ ...base, parentAuthor: '' })).toBeNull()
    expect(buildMarginReplyOperation({ ...base, parentPermlink: 'bad permlink' })).toBeNull()
    expect(buildMarginReplyOperation({ ...base, body: '   ' })).toBeNull()
    expect(buildMarginReplyOperation({ ...base, anchor: null })).toBeNull()
    expect(buildMarginReplyOperation({ ...base, anchor: { ...anchor, quote: '' } })).toBeNull()
    expect(marginReplyPermlink({ ...base, parentPermlink: '' })).toBeNull()
    expect(marginReplyPermlink({ ...base, body: '' })).toBeNull()
  })
})

describe('local notes storage', () => {
  beforeEach(() => {
    localStorage.clear()
  })

  it('saves, normalizes, filters and hides unrelated input fields', () => {
    const saved = addLocalNote({
      postAuthor: '@Alice',
      postPermlink: 'Post-One',
      anchor: simpleAnchor(),
      body: '  First local note  ',
      postingKey: 'super-secret-key'
    })
    const other = addLocalNote({
      postAuthor: 'alice',
      postPermlink: 'post-two',
      anchor: simpleAnchor({ quote: 'other quote' }),
      body: 'Other post note'
    })

    expect(saved).toMatchObject({
      postAuthor: 'alice',
      postPermlink: 'post-one',
      body: 'First local note',
      resolved: false,
      anchor: simpleAnchor()
    })
    expect(saved.id).toBeTruthy()
    expect(saved.postingKey).toBeUndefined()
    expect(other.id).not.toBe(saved.id)
    expect(localStorage.getItem(LOCAL_NOTES_STORAGE_KEY)).not.toContain('super-secret-key')

    const stored = JSON.parse(localStorage.getItem(LOCAL_NOTES_STORAGE_KEY))
    expect(stored).toHaveLength(2)
    expect(listLocalNotes()).toHaveLength(2)
    expect(listLocalNotes({ postAuthor: '@alice', postPermlink: 'POST-ONE' }).map(note => note.id)).toEqual([saved.id])
    expect(listLocalNotes({ postAuthor: 'alice', postPermlink: 'post-two' }).map(note => note.id)).toEqual([other.id])
    expect(listLocalNotes({ postAuthor: 'alice', postPermlink: 'missing' })).toEqual([])
  })

  it('caps body, quote and context lengths and rejects invalid notes', () => {
    const saved = addLocalNote({
      postAuthor: 'alice',
      postPermlink: 'post-one',
      anchor: {
        quote: 'q'.repeat(MAX_QUOTE_LENGTH + 200),
        prefix: 'p'.repeat(MAX_CONTEXT_LENGTH + 200),
        suffix: 's'.repeat(MAX_CONTEXT_LENGTH + 200),
        offset: 0,
        hash: 'bad-hash'
      },
      body: 'b'.repeat(MAX_NOTE_BODY + 200)
    })

    expect(saved).not.toBeNull()
    expect(saved.body).toHaveLength(MAX_NOTE_BODY)
    expect(saved.anchor.quote).toHaveLength(MAX_QUOTE_LENGTH)
    expect(saved.anchor.prefix).toHaveLength(MAX_CONTEXT_LENGTH)
    expect(saved.anchor.suffix).toHaveLength(MAX_CONTEXT_LENGTH)
    expect(saved.anchor.hash).toBe('')

    expect(addLocalNote({ postAuthor: 'alice', postPermlink: 'post-one', anchor: simpleAnchor(), body: '   ' })).toBeNull()
    expect(addLocalNote({ postAuthor: '', postPermlink: 'post-one', anchor: simpleAnchor(), body: 'note' })).toBeNull()
    expect(addLocalNote({ postAuthor: 'alice', postPermlink: 'post-one', anchor: { quote: '   ' }, body: 'note' })).toBeNull()
    expect(addLocalNote({
      postAuthor: 'alice',
      postPermlink: 'post-one',
      anchor: simpleAnchor({ offset: -1 }),
      body: 'note'
    })).toBeNull()
    expect(listLocalNotes({ postAuthor: 'alice', postPermlink: 'post-one' })).toHaveLength(1)
  })

  it('bounds stored notes to the newest MAX_LOCAL_NOTES records', () => {
    for (let index = 0; index < MAX_LOCAL_NOTES + 3; index += 1) {
      const record = addLocalNote({
        postAuthor: 'alice',
        postPermlink: 'cap-post',
        anchor: simpleAnchor({ offset: index }),
        body: 'note ' + index
      })
      expect(record).not.toBeNull()
    }

    const listed = listLocalNotes({ postAuthor: 'alice', postPermlink: 'cap-post' })
    expect(listed).toHaveLength(MAX_LOCAL_NOTES)
    expect(new Set(listed.map(note => note.id)).size).toBe(MAX_LOCAL_NOTES)
    expect(JSON.parse(localStorage.getItem(LOCAL_NOTES_STORAGE_KEY))).toHaveLength(MAX_LOCAL_NOTES)
    expect(listed.some(note => note.body === 'note ' + (MAX_LOCAL_NOTES + 2))).toBe(true)
    expect(listed.some(note => note.body === 'note 0')).toBe(false)
  })

  it('marks notes resolved and removes them only in the matching post scope', () => {
    const saved = addLocalNote({
      postAuthor: 'alice',
      postPermlink: 'post-one',
      anchor: simpleAnchor(),
      body: 'Toggle me'
    })

    expect(markResolved(saved.id, true, { postAuthor: 'bob', postPermlink: 'other' })).toBeNull()
    const resolved = markResolved(saved.id, true, { postAuthor: '@alice', postPermlink: 'Post-One' })
    expect(resolved).toMatchObject({ id: saved.id, resolved: true })
    expect(listLocalNotes({ postAuthor: 'alice', postPermlink: 'post-one' })[0].resolved).toBe(true)

    const reopened = markResolved(saved.id, false, { postAuthor: 'alice', postPermlink: 'post-one' })
    expect(reopened.resolved).toBe(false)
    expect(markResolved('missing-id', true)).toBeNull()

    expect(removeLocalNote(saved.id, { postAuthor: 'bob', postPermlink: 'other' })).toBe(false)
    expect(removeLocalNote(saved.id, { postAuthor: 'alice', postPermlink: 'post-one' })).toBe(true)
    expect(listLocalNotes({ postAuthor: 'alice', postPermlink: 'post-one' })).toEqual([])
    expect(removeLocalNote(saved.id)).toBe(false)
  })

  it('ignores corrupt storage and filters malformed stored records', () => {
    localStorage.setItem(LOCAL_NOTES_STORAGE_KEY, '{not json')
    expect(listLocalNotes()).toEqual([])

    localStorage.setItem(LOCAL_NOTES_STORAGE_KEY, JSON.stringify({ notes: [] }))
    expect(listLocalNotes()).toEqual([])

    localStorage.setItem(LOCAL_NOTES_STORAGE_KEY, JSON.stringify([
      { id: 'bad' },
      {
        id: 'good',
        postAuthor: 'alice',
        postPermlink: 'post-one',
        anchor: simpleAnchor(),
        body: 'valid note',
        createdAt: 10,
        updatedAt: 10
      },
      {
        id: 'good',
        postAuthor: 'alice',
        postPermlink: 'post-one',
        anchor: simpleAnchor(),
        body: 'duplicate id',
        createdAt: 20,
        updatedAt: 20
      }
    ]))
    const listed = listLocalNotes()
    expect(listed).toHaveLength(1)
    expect(listed[0]).toMatchObject({ id: 'good', body: 'valid note', postAuthor: 'alice' })
  })

  it('reports persistence failures from add, resolve and remove instead of claiming success', () => {
    const saved = addLocalNote({
      postAuthor: 'alice',
      postPermlink: 'post-one',
      anchor: simpleAnchor(),
      body: 'Keep me'
    })
    const setItem = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('QuotaExceededError')
    })
    try {
      expect(addLocalNote({
        postAuthor: 'alice',
        postPermlink: 'post-one',
        anchor: simpleAnchor({ quote: 'another passage' }),
        body: 'Cannot persist'
      })).toBeNull()
      expect(markResolved(saved.id, true, { postAuthor: 'alice', postPermlink: 'post-one' })).toBeNull()
      expect(removeLocalNote(saved.id, { postAuthor: 'alice', postPermlink: 'post-one' })).toBe(false)
    } finally {
      setItem.mockRestore()
    }

    const listed = listLocalNotes({ postAuthor: 'alice', postPermlink: 'post-one' })
    expect(listed).toHaveLength(1)
    expect(listed[0]).toMatchObject({ id: saved.id, body: 'Keep me', resolved: false })
  })
})

describe('local note fragments and share URLs', () => {
  const note = {
    postAuthor: '@Alice',
    postPermlink: 'My-Post',
    anchor: {
      quote: 'anchored words',
      prefix: 'before ',
      suffix: ' after',
      offset: 7,
      hash: HASH
    },
    body: '  A private local thought  '
  }

  it('round-trips a bounded self-contained local note fragment', () => {
    const fragment = encodeLocalNoteFragment(note)
    expect(fragment).toMatch(/^m1\.[A-Za-z0-9_-]+\.[0-9a-f]{16}$/)
    expect(fragment.length).toBeLessThanOrEqual(MAX_FRAGMENT_LENGTH)
    expect(fragment).not.toContain('anchored words')
    expect(decodeLocalNoteFragment(fragment)).toEqual({
      postAuthor: 'alice',
      postPermlink: 'my-post',
      anchor: note.anchor,
      body: 'A private local thought'
    })
    expect(decodeLocalNoteFragment('#' + fragment)).toEqual(decodeLocalNoteFragment(fragment))
    expect(decodeLocalNoteFragment('anchor=' + fragment)).toEqual(decodeLocalNoteFragment(fragment))
  })

  it('rejects tampered, malformed and oversized fragments', () => {
    const fragment = encodeLocalNoteFragment(note)
    const tamperedChecksum = fragment.slice(0, -1) + (fragment.endsWith('0') ? '1' : '0')
    const marker = fragment.indexOf('.', 3)
    const tamperedPayload = fragment.slice(0, marker + 1) +
      (fragment[marker + 1] === 'A' ? 'B' : 'A') + fragment.slice(marker + 2)

    expect(decodeLocalNoteFragment(tamperedChecksum)).toBeNull()
    expect(decodeLocalNoteFragment(tamperedPayload)).toBeNull()
    expect(decodeLocalNoteFragment(null)).toBeNull()
    expect(decodeLocalNoteFragment('')).toBeNull()
    expect(decodeLocalNoteFragment('m1.not-valid')).toBeNull()
    expect(decodeLocalNoteFragment('m1.%%%%.' + '0'.repeat(16))).toBeNull()
    expect(decodeLocalNoteFragment('m1.' + 'A'.repeat(MAX_FRAGMENT_LENGTH) + '.' + '0'.repeat(16))).toBeNull()
    expect(decodeLocalNoteFragment('%E0%A4%A')).toBeNull()
  })

  it('rejects fragments whose note fields or encoded size exceed the caps', () => {
    expect(encodeLocalNoteFragment(null)).toBeNull()
    expect(encodeLocalNoteFragment({ ...note, postAuthor: '' })).toBeNull()
    expect(encodeLocalNoteFragment({ ...note, anchor: { ...note.anchor, quote: '  ' } })).toBeNull()
    expect(encodeLocalNoteFragment({ ...note, body: 42 })).toBeNull()
    expect(encodeLocalNoteFragment({ ...note, body: 'b'.repeat(MAX_FRAGMENT_BODY + 1) })).toBeNull()
    expect(encodeLocalNoteFragment({ ...note, anchor: { ...note.anchor, quote: 'q'.repeat(MAX_FRAGMENT_QUOTE + 1) } })).toBeNull()
    expect(encodeLocalNoteFragment({
      ...note,
      anchor: { ...note.anchor, prefix: 'p'.repeat(MAX_FRAGMENT_CONTEXT + 1) }
    })).toBeNull()
    expect(encodeLocalNoteFragment({
      ...note,
      anchor: {
        ...note.anchor,
        quote: 'q'.repeat(MAX_FRAGMENT_QUOTE),
        prefix: 'p'.repeat(MAX_FRAGMENT_CONTEXT),
        suffix: 's'.repeat(MAX_FRAGMENT_CONTEXT)
      },
      body: 'b'.repeat(MAX_FRAGMENT_BODY)
    })).toBeNull()
  })

  it('builds and parses published and local share URLs', () => {
    const published = shareNoteUrl({
      postAuthor: '@Alice',
      postPermlink: 'My-Post',
      noteAuthor: '@Bob',
      notePermlink: 'Re-Post-1'
    })
    expect(published).toBe('/@alice/my-post/notes?note=bob%2Fre-post-1#n-bob-re-post-1')
    expect(parseShareNoteUrl(published)).toEqual({
      postAuthor: 'alice',
      postPermlink: 'my-post',
      noteAuthor: 'bob',
      notePermlink: 're-post-1',
      note: { author: 'bob', permlink: 're-post-1' },
      localNote: null,
      hash: 'n-bob-re-post-1'
    })
    expect(parseShareNoteUrl('https://banksia.io' + published).postAuthor).toBe('alice')
    expect(parseShareNoteUrl('/@alice/my-post/notes?note=bob%2Fre-post-1')).toMatchObject({
      note: { author: 'bob', permlink: 're-post-1' },
      hash: ''
    })
    expect(parseShareNoteUrl('/@alice/my-post/notes#n-bob-re-post-1')).toMatchObject({
      note: null,
      hash: 'n-bob-re-post-1'
    })
    expect(parseShareNoteUrl('/@hive.fund/my-post/notes?note=bob%2Fre-post-1#n-bob-re-post-1')).toMatchObject({
      postAuthor: 'hive.fund',
      note: { author: 'bob', permlink: 're-post-1' }
    })

    const local = shareNoteUrl({
      postAuthor: 'alice',
      postPermlink: 'my-post',
      anchor: note.anchor,
      body: 'local thought'
    })
    expect(local.startsWith('/@alice/my-post/notes#anchor=m1.')).toBe(true)
    const parsedLocal = parseShareNoteUrl(local)
    expect(parsedLocal.postAuthor).toBe('alice')
    expect(parsedLocal.postPermlink).toBe('my-post')
    expect(parsedLocal.note).toBeNull()
    expect(parsedLocal.localNote).toMatchObject({
      postAuthor: 'alice',
      postPermlink: 'my-post',
      anchor: note.anchor,
      body: 'local thought'
    })

    const shared = shareNoteUrl({
      postAuthor: 'alice',
      postPermlink: 'my-post',
      localNote: { ...note, postAuthor: 'alice', postPermlink: 'my-post' }
    })
    expect(parseShareNoteUrl(shared).localNote.body).toBe('A private local thought')

    expect(parseShareNoteUrl('/@alice/my-post/notes#anchor=m1.bad.bad')).toBeNull()
    expect(parseShareNoteUrl('/@alice/my-post/other#anchor=x')).toBeNull()
    expect(parseShareNoteUrl('/@alice/my-post/notes?note=not-a-ref#n-bad')).toMatchObject({ note: null })
    expect(parseShareNoteUrl('/@alice/not a permlink/notes')).toBeNull()
    expect(parseShareNoteUrl('')).toBeNull()
    expect(parseShareNoteUrl(null)).toBeNull()
    expect(shareNoteUrl({ postAuthor: 'alice', postPermlink: '' })).toBeNull()
    expect(shareNoteUrl({
      postAuthor: 'alice',
      postPermlink: 'my-post',
      anchor: note.anchor,
      body: 'b'.repeat(MAX_FRAGMENT_BODY + 1)
    })).toBeNull()
  })
})
