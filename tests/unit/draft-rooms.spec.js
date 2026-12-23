import { describe, expect, it } from 'vitest'

import {
  RoomError,
  MAX_ANCHOR_CONTEXT_CHARS,
  MAX_AUTHOR_CHARS,
  MAX_COMMENT_CHARS,
  MAX_ROOM_APPROVALS,
  MAX_ROOM_BENEFICIARIES,
  MAX_ROOM_BODY_CHARS,
  MAX_ROOM_BUNDLE_BYTES,
  MAX_ROOM_COMMENTS,
  MAX_ROOM_REVISIONS,
  MAX_ROOM_TAGS,
  MAX_ROOM_TITLE_CHARS,
  MAX_ROOMS,
  ROOM_BUNDLE_FORMAT,
  ROOM_BUNDLE_VERSION,
  ROOM_FILE_EXTENSION,
  ROOM_KDF_ITERATIONS,
  ROOM_KDF_MAX_ITERATIONS,
  ROOM_KDF_MIN_ITERATIONS,
  ROOM_STORAGE_KEY,
  ROOM_VERSION,
  addAnchoredComment,
  addRevision,
  approveRevision,
  createRoom,
  downloadRoomBundle,
  hashRoomContent,
  mergeRoomRevisions,
  normalizeRoom,
  openRoom,
  readRoomBundleFile,
  readRooms,
  removeRoomById,
  roomBundleFileName,
  sealRoom,
  setCommentResolved,
  threeWayMerge,
  updateRoomMeta,
  upsertRoom,
  verifyRoomHashes,
  writeRooms
} from '../../src/services/publishing/draftRooms.js'

const T0 = 1700000000000
const PASS = 'correct horse battery staple'

function rawBase (overrides = {}) {
  return {
    title: 'Draft',
    body: 'alpha\nbeta\ngamma',
    tags: ['draft'],
    beneficiaries: [{ account: 'alice', weight: 500 }],
    ...overrides
  }
}

function rawRevision (id, content = rawBase(), overrides = {}) {
  return {
    id,
    author: 'alice',
    createdAt: T0,
    title: content.title,
    body: content.body,
    tags: content.tags,
    beneficiaries: content.beneficiaries,
    contentHash: 'a'.repeat(64),
    ...overrides
  }
}

function rawRoom (overrides = {}) {
  const base = overrides.base || rawBase()
  const revisions = overrides.revisions || [rawRevision('rev-1', base)]
  return {
    v: ROOM_VERSION,
    id: 'room-test',
    title: 'Test room',
    base,
    revisions,
    comments: [],
    approvals: [],
    updatedAt: T0,
    ...overrides
  }
}

function syncCode (fn) {
  try {
    fn()
  } catch (error) {
    return error instanceof RoomError ? error.code : 'unexpected'
  }
  return null
}

function memoryStorage () {
  const map = new Map()
  return {
    getItem (key) { return map.has(key) ? map.get(key) : null },
    setItem (key, value) { map.set(key, String(value)) },
    removeItem (key) { map.delete(key) }
  }
}

async function seededRoom (overrides = {}, now = T0) {
  return createRoom({
    id: 'room-seed',
    revisionId: 'rev-1',
    title: 'Draft',
    body: 'alpha\nbeta\ngamma',
    tags: ['draft'],
    beneficiaries: [{ account: 'alice', weight: 500 }],
    author: 'alice',
    roomTitle: 'Test room',
    createdAt: now,
    ...overrides
  }, now)
}

async function sampleRoom (id = 'room-sealed', now = T0) {
  let room = await seededRoom({
    id,
    title: 'Secret draft',
    body: 'SECRET DRAFT TEXT\nsecond line',
    tags: ['secret'],
    beneficiaries: [{ account: 'alice', weight: 500 }],
    author: 'alice',
    roomTitle: 'Sealed room'
  }, now)
  room = addAnchoredComment(room, {
    quote: 'SECRET DRAFT TEXT',
    body: 'A private note',
    author: 'alice',
    start: 0
  }, now + 1)
  room = approveRevision(room, { revisionId: 'rev-1', author: 'alice' }, now + 2)
  return room
}

function flipBase64UrlChar (value) {
  return (value[0] === 'A' ? 'B' : 'A') + value.slice(1)
}

async function openCode (bundle, passphrase = PASS) {
  try {
    await openRoom({ bundle, passphrase })
    return 'ok'
  } catch (error) {
    return error instanceof RoomError ? error.code : 'unexpected'
  }
}

describe('draft rooms: room validation and normalization', () => {
  it('normalizes, sanitizes and caps raw room fields', () => {
    const raw = rawRoom({
      title: '  Room   Title  ',
      base: rawBase({
        title: '  Base   Title  ',
        body: 'line one\nline two',
        tags: ['a', 'a', 'b']
      }),
      revisions: [
        {
          id: 'rev-1',
          author: '  Alice  ',
          createdAt: T0,
          title: '  Base   Title  ',
          body: 'line one\nline two',
          tags: ['a', 'a', 'b'],
          beneficiaries: [{ account: 'alice', weight: 500 }],
          contentHash: 'f'.repeat(64),
          extra: 'drop me'
        },
        {
          id: 'rev-2',
          author: '',
          createdAt: -5,
          title: 'Second',
          body: 'x',
          tags: [],
          beneficiaries: [],
          contentHash: 'not-a-hash'
        }
      ],
      comments: [
        {
          id: 'cmt-1',
          author: '  Bob ',
          createdAt: T0,
          anchor: { quote: 'line one', prefix: '', suffix: '\nline two', start: 0 },
          body: '  Note  ',
          resolved: true,
          extra: 1
        },
        {
          id: 'cmt-bad',
          author: 'eve',
          createdAt: T0,
          anchor: { quote: '   ', prefix: '', suffix: '', start: 0 },
          body: 'bad anchor',
          resolved: false
        }
      ],
      approvals: [
        { id: 'apr-1', author: 'alice', revisionId: 'rev-1', createdAt: T0 },
        { id: 'apr-2', author: 'alice', revisionId: 'rev-1', createdAt: T0 },
        { id: 'apr-3', author: 'bob', revisionId: 'missing-rev', createdAt: T0 }
      ]
    })
    const room = normalizeRoom(raw, T0)
    expect(room.v).toBe(ROOM_VERSION)
    expect(room.title).toBe('Room Title')
    expect(room.base).toEqual({
      title: 'Base Title',
      body: 'line one\nline two',
      tags: ['a', 'b'],
      beneficiaries: [{ account: 'alice', weight: 500 }]
    })
    expect(room.revisions).toHaveLength(2)
    expect(room.revisions[0]).toEqual({
      id: 'rev-1',
      author: 'Alice',
      createdAt: T0,
      title: 'Base Title',
      body: 'line one\nline two',
      tags: ['a', 'b'],
      beneficiaries: [{ account: 'alice', weight: 500 }],
      contentHash: 'f'.repeat(64)
    })
    expect(room.revisions[1].author).toBe('local')
    expect(room.revisions[1].createdAt).toBe(T0)
    expect(room.revisions[1].contentHash).toBe('')
    expect(room.comments).toHaveLength(1)
    expect(room.comments[0]).toEqual({
      id: 'cmt-1',
      author: 'Bob',
      createdAt: T0,
      anchor: { quote: 'line one', prefix: '', suffix: '\nline two', start: 0 },
      body: 'Note',
      resolved: true
    })
    expect(room.approvals).toHaveLength(1)
    expect(room.approvals[0]).toEqual({
      id: 'apr-1',
      author: 'alice',
      revisionId: 'rev-1',
      createdAt: T0
    })
  })

  it('rejects malformed rooms and unsupported versions', () => {
    expect(syncCode(() => normalizeRoom(null))).toBe('invalid-room')
    expect(syncCode(() => normalizeRoom([]))).toBe('invalid-room')
    expect(syncCode(() => normalizeRoom(rawRoom({ v: 2 })))).toBe('unsupported-version')
    expect(syncCode(() => normalizeRoom(rawRoom({ v: undefined })))).toBe('invalid-room')
    expect(syncCode(() => normalizeRoom(rawRoom({ v: '1' })))).toBe('invalid-room')
    expect(syncCode(() => normalizeRoom(rawRoom({ id: 'bad id' })))).toBe('invalid-room')
    expect(syncCode(() => normalizeRoom(rawRoom({ id: '' })))).toBe('invalid-room')
  })

  it('round-trips a valid room through JSON', async () => {
    const room = await seededRoom()
    const parsed = JSON.parse(JSON.stringify(room))
    expect(normalizeRoom(parsed, T0)).toEqual(room)
  })

  it('caps oversized array fields on normalize', () => {
    const rawRevisions = rawRoom({
      revisions: Array.from({ length: MAX_ROOM_REVISIONS + 25 }, (_, i) => (
        rawRevision('rev-' + i, rawBase(), { createdAt: T0 + i })
      ))
    })
    const revisionsRoom = normalizeRoom(rawRevisions, T0)
    expect(revisionsRoom.revisions).toHaveLength(MAX_ROOM_REVISIONS)
    expect(revisionsRoom.revisions[0].id).toBe('rev-25')

    const rawComments = rawRoom({
      base: rawBase({ body: 'alpha' }),
      comments: Array.from({ length: MAX_ROOM_COMMENTS + 30 }, (_, i) => ({
        id: 'cmt-' + i,
        author: 'alice',
        createdAt: T0 + i,
        anchor: { quote: 'alpha', prefix: '', suffix: '', start: 0 },
        body: 'note ' + i,
        resolved: false
      }))
    })
    const commentsRoom = normalizeRoom(rawComments, T0)
    expect(commentsRoom.comments).toHaveLength(MAX_ROOM_COMMENTS)
    expect(commentsRoom.comments[0].id).toBe('cmt-30')

    const rawApprovals = rawRoom({
      approvals: Array.from({ length: MAX_ROOM_APPROVALS + 40 }, (_, i) => ({
        id: 'apr-' + i,
        author: 'user' + i,
        revisionId: 'rev-1',
        createdAt: T0
      }))
    })
    const approvalsRoom = normalizeRoom(rawApprovals, T0)
    expect(approvalsRoom.approvals).toHaveLength(MAX_ROOM_APPROVALS)
    expect(approvalsRoom.approvals[0].id).toBe('apr-40')
  })
})

describe('draft rooms: revisions, comments, approvals and metadata', () => {
  it('creates a room whose base is its first revision', async () => {
    const room = await createRoom({
      id: 'room-create',
      revisionId: 'rev-1',
      title: '  First   draft  ',
      body: 'line one\nline two',
      tags: ['draft', 'draft', 'handoff'],
      beneficiaries: [{ account: 'alice', weight: 500 }],
      author: '  Alice  ',
      roomTitle: '  Editorial   room  ',
      createdAt: T0
    }, T0)
    expect(room.v).toBe(ROOM_VERSION)
    expect(room.id).toBe('room-create')
    expect(room.title).toBe('Editorial room')
    expect(room.base).toEqual({
      title: 'First draft',
      body: 'line one\nline two',
      tags: ['draft', 'handoff'],
      beneficiaries: [{ account: 'alice', weight: 500 }]
    })
    expect(room.revisions).toHaveLength(1)
    expect(room.revisions[0]).toMatchObject({
      id: 'rev-1',
      author: 'Alice',
      createdAt: T0,
      title: 'First draft',
      body: 'line one\nline two',
      tags: ['draft', 'handoff'],
      beneficiaries: [{ account: 'alice', weight: 500 }]
    })
    expect(room.revisions[0].contentHash).toBe(await hashRoomContent(room.base))
    expect(room.revisions[0].contentHash).toMatch(/^[0-9a-f]{64}$/)
    expect(room.comments).toEqual([])
    expect(room.approvals).toEqual([])
    expect(room.updatedAt).toBe(T0)
  })

  it('generates ids and defaults when creation inputs are omitted', async () => {
    const room = await createRoom({ title: 'Auto' }, T0)
    expect(room.id).toMatch(/^room-/)
    expect(room.title).toBe('Auto')
    expect(room.base).toEqual({ title: 'Auto', body: '', tags: [], beneficiaries: [] })
    expect(room.revisions).toHaveLength(1)
    expect(room.revisions[0].id).toMatch(/^rev-/)
    expect(room.revisions[0].author).toBe('local')
    expect(room.revisions[0].contentHash).toBe(await hashRoomContent(room.base))
  })

  it('caps created text fields, tags and beneficiaries', async () => {
    const room = await createRoom({
      id: 'room-caps',
      title: '  Big   title  ',
      body: 'b'.repeat(MAX_ROOM_BODY_CHARS + 100),
      tags: Array.from({ length: MAX_ROOM_TAGS + 5 }, (_, i) => 'tag' + i),
      beneficiaries: Array.from({ length: MAX_ROOM_BENEFICIARIES + 3 }, (_, i) => ({
        account: 'user' + i,
        weight: 100 + i
      })),
      author: '  ',
      roomTitle: '  Room   Name  ',
      createdAt: T0
    }, T0)
    expect(room.title).toBe('Room Name')
    expect(room.base.title).toBe('Big title')
    expect(room.base.body).toHaveLength(MAX_ROOM_BODY_CHARS)
    expect(room.base.tags).toHaveLength(MAX_ROOM_TAGS)
    expect(room.base.tags[0]).toBe('tag0')
    expect(room.base.beneficiaries).toHaveLength(MAX_ROOM_BENEFICIARIES)
    expect(room.base.beneficiaries[0]).toEqual({ account: 'user0', weight: 100 })
    expect(room.revisions[0].author).toBe('local')
    expect(room.revisions[0].contentHash).toBe(await hashRoomContent(room.base))

    const longRoom = await createRoom({
      id: 'room-long',
      title: 't'.repeat(500),
      roomTitle: 'r'.repeat(500),
      author: 'a'.repeat(MAX_AUTHOR_CHARS + 20),
      createdAt: T0
    }, T0)
    expect(longRoom.title).toHaveLength(MAX_ROOM_TITLE_CHARS)
    expect(longRoom.base.title).toHaveLength(MAX_ROOM_TITLE_CHARS)
    expect(longRoom.revisions[0].author).toHaveLength(MAX_AUTHOR_CHARS)
  })

  it('appends revisions, updates the base and inherits partial fields', async () => {
    const room = await seededRoom()
    const first = room.revisions[0]
    const next = await addRevision(room, { body: 'alpha\nbeta changed\ngamma' }, T0 + 100)
    expect(next.revisions).toHaveLength(2)
    expect(next.revisions[1].body).toBe('alpha\nbeta changed\ngamma')
    expect(next.revisions[1].title).toBe('Draft')
    expect(next.revisions[1].tags).toEqual(['draft'])
    expect(next.revisions[1].beneficiaries).toEqual([{ account: 'alice', weight: 500 }])
    expect(next.revisions[1].author).toBe('alice')
    expect(next.revisions[1].contentHash).not.toBe(first.contentHash)
    expect(next.base).toEqual({
      title: 'Draft',
      body: 'alpha\nbeta changed\ngamma',
      tags: ['draft'],
      beneficiaries: [{ account: 'alice', weight: 500 }]
    })
    expect(next.revisions[1].contentHash).toBe(await hashRoomContent(next.base))
    expect(next.updatedAt).toBe(T0 + 100)
    expect(room.revisions).toHaveLength(1)
    expect(room.base.body).toBe('alpha\nbeta\ngamma')

    const second = await addRevision(next, {
      title: 'New title',
      body: 'fresh text',
      tags: ['a', 'b'],
      beneficiaries: [{ account: 'bob', weight: 250 }],
      author: 'bob'
    }, T0 + 200)
    expect(second.revisions).toHaveLength(3)
    expect(second.revisions[2].id).not.toBe(second.revisions[1].id)
    expect(second.revisions[2].author).toBe('bob')
    expect(second.revisions[2].createdAt).toBe(T0 + 200)
    expect(second.base).toEqual({
      title: 'New title',
      body: 'fresh text',
      tags: ['a', 'b'],
      beneficiaries: [{ account: 'bob', weight: 250 }]
    })
    expect(second.revisions[2].contentHash).toBe(await hashRoomContent(second.base))
    expect(second.updatedAt).toBe(T0 + 200)
  })

  it('rejects revisions when the revision cap is reached', async () => {
    const capped = normalizeRoom(rawRoom({
      revisions: Array.from({ length: MAX_ROOM_REVISIONS + 25 }, (_, i) => (
        rawRevision('rev-' + i, rawBase(), { createdAt: T0 + i })
      ))
    }), T0)
    await expect(addRevision(capped, { body: 'another' }, T0 + 500)).rejects.toMatchObject({ code: 'room-full' })
  })

  it('derives comment anchors, context and offsets from the base body', () => {
    const body = 'start ' + 'x'.repeat(60) + ' TARGET passage ' + 'y'.repeat(60) + ' end'
    const quote = 'TARGET passage'
    const start = body.indexOf(quote)
    const room = rawRoom({ base: rawBase({ body }) })
    const next = addAnchoredComment(room, {
      quote,
      body: '  Please tighten this.  ',
      author: '  Editor  '
    }, T0 + 10)
    expect(next.comments).toHaveLength(1)
    const comment = next.comments[0]
    expect(comment.anchor.quote).toBe(quote)
    expect(comment.anchor.start).toBe(start)
    expect(comment.anchor.prefix).toBe(body.slice(start - MAX_ANCHOR_CONTEXT_CHARS, start))
    expect(comment.anchor.suffix).toBe(body.slice(start + quote.length, start + quote.length + MAX_ANCHOR_CONTEXT_CHARS))
    expect(comment.anchor.prefix).toHaveLength(MAX_ANCHOR_CONTEXT_CHARS)
    expect(comment.anchor.suffix).toHaveLength(MAX_ANCHOR_CONTEXT_CHARS)
    expect(comment.body).toBe('Please tighten this.')
    expect(comment.author).toBe('Editor')
    expect(comment.resolved).toBe(false)
    expect(comment.id).toMatch(/^cmt-/)
    expect(next.updatedAt).toBe(T0 + 10)
    expect(room.comments).toHaveLength(0)
  })

  it('uses offsets and context hints to disambiguate repeated quotes', () => {
    const body = 'needle first then needle second'
    const second = body.lastIndexOf('needle')
    const room = rawRoom({ base: rawBase({ body }) })
    const byStart = addAnchoredComment(room, { quote: 'needle', body: 'second', start: second })
    expect(byStart.comments[0].anchor.start).toBe(second)
    const byDefault = addAnchoredComment(room, { quote: 'needle', body: 'first' })
    expect(byDefault.comments[0].anchor.start).toBe(0)
    const byHint = addAnchoredComment(room, {
      quote: 'needle',
      body: 'hinted',
      prefix: body.slice(second - 5, second),
      suffix: body.slice(second + 6, second + 13)
    })
    expect(byHint.comments[0].anchor.start).toBe(second)
  })

  it('rejects missing quotes, empty comments and full comment lists', () => {
    const room = rawRoom({ base: rawBase({ body: 'alpha beta' }) })
    expect(syncCode(() => addAnchoredComment(room, { quote: 'missing', body: 'note' }))).toBe('anchor-not-found')
    expect(syncCode(() => addAnchoredComment(room, { quote: '   ', body: 'note' }))).toBe('invalid-input')
    expect(syncCode(() => addAnchoredComment(room, { quote: 'alpha', body: '   ' }))).toBe('invalid-input')

    const longComment = addAnchoredComment(room, {
      quote: 'alpha',
      body: 'z'.repeat(MAX_COMMENT_CHARS + 50)
    })
    expect(longComment.comments[0].body).toHaveLength(MAX_COMMENT_CHARS)

    const capped = normalizeRoom(rawRoom({
      base: rawBase({ body: 'alpha' }),
      comments: Array.from({ length: MAX_ROOM_COMMENTS + 30 }, (_, i) => ({
        id: 'cmt-' + i,
        author: 'alice',
        createdAt: T0 + i,
        anchor: { quote: 'alpha', prefix: '', suffix: '', start: 0 },
        body: 'note ' + i,
        resolved: false
      }))
    }), T0)
    expect(syncCode(() => addAnchoredComment(capped, { quote: 'alpha', body: 'extra' }, T0 + 100))).toBe('room-full')
  })

  it('resolves and reopens comments without touching the original room', () => {
    const room = rawRoom({ base: rawBase({ body: 'alpha beta' }) })
    const withComment = addAnchoredComment(room, {
      quote: 'alpha',
      body: 'tighten',
      author: 'editor'
    }, T0 + 1)
    const id = withComment.comments[0].id
    expect(setCommentResolved(withComment, id).comments[0].resolved).toBe(true)
    const resolved = setCommentResolved(withComment, id, true, T0 + 2)
    expect(resolved.comments[0].resolved).toBe(true)
    expect(resolved.comments[0].body).toBe('tighten')
    expect(resolved.updatedAt).toBe(T0 + 2)
    expect(withComment.comments[0].resolved).toBe(false)
    const reopened = setCommentResolved(resolved, id, false, T0 + 3)
    expect(reopened.comments[0].resolved).toBe(false)
    expect(reopened.updatedAt).toBe(T0 + 3)
    const same = setCommentResolved(reopened, id, false, T0 + 4)
    expect(same.comments[0].resolved).toBe(false)
    expect(same.updatedAt).toBe(T0 + 3)
    expect(syncCode(() => setCommentResolved(withComment, 'missing', true, T0 + 5))).toBe('not-found')
  })

  it('approves revisions once per author and rejects unknown revisions', async () => {
    const room = await seededRoom()
    const revisionId = room.revisions[0].id
    const approved = approveRevision(room, { revisionId, author: '  Alice  ' }, T0 + 10)
    expect(approved.approvals).toHaveLength(1)
    expect(approved.approvals[0]).toMatchObject({
      author: 'Alice',
      revisionId,
      createdAt: T0 + 10
    })
    expect(approved.approvals[0].id).toMatch(/^apr-/)
    expect(approved.updatedAt).toBe(T0 + 10)
    expect(room.approvals).toHaveLength(0)

    const duplicate = approveRevision(approved, { revisionId, author: 'Alice' }, T0 + 20)
    expect(duplicate.approvals).toHaveLength(1)
    expect(duplicate.approvals[0].id).toBe(approved.approvals[0].id)

    const second = approveRevision(duplicate, { revisionId, author: 'bob' }, T0 + 30)
    expect(second.approvals).toHaveLength(2)
    expect(second.approvals[1]).toMatchObject({ author: 'bob', revisionId, createdAt: T0 + 30 })

    expect(syncCode(() => approveRevision(second, { revisionId: 'missing', author: 'bob' }, T0 + 40))).toBe('not-found')
    expect(syncCode(() => approveRevision(second, { revisionId: '', author: 'bob' }))).toBe('invalid-input')

    const capped = normalizeRoom(rawRoom({
      approvals: Array.from({ length: MAX_ROOM_APPROVALS + 40 }, (_, i) => ({
        id: 'apr-' + i,
        author: 'user' + i,
        revisionId: 'rev-1',
        createdAt: T0
      }))
    }), T0)
    expect(syncCode(() => approveRevision(capped, { revisionId: 'rev-1', author: 'new-user' }, T0 + 100))).toBe('room-full')
  })

  it('updates room metadata only when the title changes', async () => {
    const room = await seededRoom()
    const next = updateRoomMeta(room, { title: '  Editorial   handoff  ' }, T0 + 50)
    expect(next.title).toBe('Editorial handoff')
    expect(next.updatedAt).toBe(T0 + 50)
    expect(next.base).toEqual(room.base)
    expect(room.title).toBe('Test room')
    const same = updateRoomMeta(next, { title: 'Editorial handoff' }, T0 + 60)
    expect(same.title).toBe('Editorial handoff')
    expect(same.updatedAt).toBe(T0 + 50)
    const untouched = updateRoomMeta(room, {}, T0 + 70)
    expect(untouched.title).toBe('Test room')
    expect(untouched.updatedAt).toBe(T0)
  })

  it('verifies revision content hashes and rejects mismatches', async () => {
    const room = await seededRoom()
    expect(await verifyRoomHashes(room)).toBe(true)
    const tampered = {
      ...room,
      revisions: [{ ...room.revisions[0], body: 'tampered' }]
    }
    await expect(verifyRoomHashes(tampered)).rejects.toMatchObject({ code: 'hash-mismatch' })
    const missing = {
      ...room,
      revisions: [{ ...room.revisions[0], contentHash: '' }]
    }
    await expect(verifyRoomHashes(missing)).rejects.toMatchObject({ code: 'hash-mismatch' })
  })
})

describe('draft rooms: line-based three-way merge', () => {
  it('applies non-overlapping edits and additions cleanly', () => {
    const base = 'one\ntwo\nthree\nfour\nfive'
    expect(threeWayMerge({
      base,
      ours: 'ONE\ntwo\nthree\nfour\nfive',
      theirs: 'one\ntwo\nthree\nfour\nFIVE'
    })).toEqual({
      text: 'ONE\ntwo\nthree\nfour\nFIVE',
      clean: true,
      conflicts: []
    })

    expect(threeWayMerge({
      base: 'a\nb\nc\nd',
      ours: 'a\nx\nb\nc\nd\ny',
      theirs: 'a\nb\nd'
    })).toEqual({
      text: 'a\nx\nb\nd\ny',
      clean: true,
      conflicts: []
    })
  })

  it('applies identical edits once', () => {
    expect(threeWayMerge({
      base: 'a\nb\nc',
      ours: 'a\nc',
      theirs: 'a\nc'
    })).toEqual({ text: 'a\nc', clean: true, conflicts: [] })

    expect(threeWayMerge({
      base: 'a\nb',
      ours: 'a\nx\nb',
      theirs: 'a\nx\nb'
    })).toEqual({ text: 'a\nx\nb', clean: true, conflicts: [] })
  })

  it('reports overlapping edits as deterministic conflicts', () => {
    const base = 'alpha\nbeta\ngamma'
    const ours = 'alpha\nOURS\ngamma'
    const theirs = 'alpha\nTHEIRS\ngamma'
    const first = threeWayMerge({ base, ours, theirs })
    expect(first.clean).toBe(false)
    expect(first.conflicts).toEqual([{ start: 1, ours: 'OURS', theirs: 'THEIRS' }])
    expect(first.text).toBe('alpha\n<<<<<<< ours\nOURS\n=======\nTHEIRS\n>>>>>>> theirs\ngamma')
    expect(threeWayMerge({ base, ours, theirs })).toEqual(first)

    const swapped = threeWayMerge({ base, ours: theirs, theirs: ours })
    expect(swapped.conflicts).toEqual([{ start: 1, ours: 'THEIRS', theirs: 'OURS' }])
    expect(swapped.text).toBe('alpha\n<<<<<<< ours\nTHEIRS\n=======\nOURS\n>>>>>>> theirs\ngamma')
  })

  it('reports differing insertions at the same position as conflicts', () => {
    const base = 'a\nb'
    const result = threeWayMerge({ base, ours: 'a\nx\nb', theirs: 'a\ny\nb' })
    expect(result.clean).toBe(false)
    expect(result.conflicts).toEqual([{ start: 1, ours: 'x', theirs: 'y' }])
    expect(result.text).toBe('a\n<<<<<<< ours\nx\n=======\ny\n>>>>>>> theirs\nb')
    expect(threeWayMerge({ base, ours: 'a\nx\nb', theirs: 'a\ny\nb' })).toEqual(result)
  })

  it('conflicts when the other side edits inside a deleted span', () => {
    const base = 'a\nb\nc\nd'
    const result = threeWayMerge({
      base,
      ours: 'a\nd',
      theirs: 'a\nb\nX\nc\nd'
    })
    expect(result.clean).toBe(false)
    expect(result.conflicts).toEqual([{ start: 1, ours: '', theirs: 'b\nX\nc' }])
    expect(result.text).toBe('a\n<<<<<<< ours\n=======\nb\nX\nc\n>>>>>>> theirs\nd')
  })

  it('keeps multiple conflicts in stable base order', () => {
    const base = '1\n2\n3\n4\n5'
    const ours = '1\na\n3\nb\n5'
    const theirs = '1\nx\n3\ny\n5'
    const result = threeWayMerge({ base, ours, theirs })
    expect(result.clean).toBe(false)
    expect(result.conflicts).toEqual([
      { start: 1, ours: 'a', theirs: 'x' },
      { start: 3, ours: 'b', theirs: 'y' }
    ])
    expect(result.text).toBe(
      '1\n<<<<<<< ours\na\n=======\nx\n>>>>>>> theirs\n3\n' +
      '<<<<<<< ours\nb\n=======\ny\n>>>>>>> theirs\n5'
    )
    expect(threeWayMerge({ base, ours, theirs })).toEqual(result)
  })

  it('normalizes CRLF input and handles adjacent changes and trailing newlines', () => {
    expect(threeWayMerge({
      base: 'a\nb\nc',
      ours: 'a\r\nB\r\nc',
      theirs: 'a\nb\nC'
    })).toEqual({ text: 'a\nB\nC', clean: true, conflicts: [] })

    expect(threeWayMerge({
      base: 'a\nb\n',
      ours: 'a\nB\n',
      theirs: 'a\nb\n'
    })).toEqual({ text: 'a\nB\n', clean: true, conflicts: [] })
  })

  it('rejects merges that exceed the line budget', () => {
    const base = Array.from({ length: 5000 }, (_, i) => 'line-' + i).join('\n')
    const ours = Array.from({ length: 5000 }, () => 'ours').join('\n')
    const theirs = Array.from({ length: 5000 }, () => 'theirs').join('\n')
    expect(syncCode(() => threeWayMerge({ base, ours, theirs }))).toBe('merge-too-large')
  })
})

describe('draft rooms: merging room revisions', () => {
  it('merges non-overlapping revision edits and returns a saveable draft', async () => {
    const baseRoom = await seededRoom()
    const baseRevision = baseRoom.revisions[0]
    const withTheirs = await addRevision(baseRoom, {
      title: 'Draft v2',
      body: 'alpha\nBETA\ngamma',
      tags: ['draft', 'handoff']
    }, T0 + 100)
    const theirsRevision = withTheirs.revisions[1]
    const withOurs = await addRevision(withTheirs, {
      body: 'alpha\nbeta\nGAMMA',
      beneficiaries: [{ account: 'bob', weight: 250 }]
    }, T0 + 200)
    const oursRevision = withOurs.revisions[2]
    expect(oursRevision.title).toBe('Draft v2')

    const result = mergeRoomRevisions({
      room: withOurs,
      oursRevision: oursRevision.id,
      theirsRevision: theirsRevision.id,
      base: baseRevision.id
    })
    expect(result.clean).toBe(true)
    expect(result.conflicts).toEqual([])
    expect(result.text).toBe('alpha\nBETA\nGAMMA')
    expect(result.draft).toEqual({
      title: 'Draft v2',
      body: 'alpha\nBETA\nGAMMA',
      tags: ['draft', 'handoff'],
      beneficiaries: [{ account: 'bob', weight: 250 }]
    })

    const saved = await addRevision(withOurs, { ...result.draft, author: 'carol' }, T0 + 300)
    expect(saved.revisions).toHaveLength(4)
    expect(saved.base).toEqual(result.draft)
    expect(saved.revisions[3].author).toBe('carol')
    expect(saved.revisions[3].contentHash).toBe(await hashRoomContent(saved.base))
  })

  it('reports field conflicts even when the body merges cleanly', async () => {
    const baseRoom = await seededRoom({ id: 'room-field-conflict' })
    const them = await addRevision(baseRoom, {
      title: 'Their title',
      body: 'alpha\nBETA\ngamma',
      tags: ['draft', 'theirs'],
      beneficiaries: [{ account: 'bob', weight: 500 }]
    }, T0 + 10)
    const us = await addRevision(them, {
      title: 'Our title',
      body: 'ALPHA\nbeta\ngamma',
      tags: ['draft', 'ours'],
      beneficiaries: [{ account: 'carol', weight: 750 }]
    }, T0 + 20)

    const merged = mergeRoomRevisions({
      room: us,
      oursRevision: us.revisions[2].id,
      theirsRevision: them.revisions[1].id,
      base: baseRoom.revisions[0].id
    })

    expect(merged.clean).toBe(false)
    expect(merged.conflicts).toEqual([])
    expect(merged.text).toBe('ALPHA\nBETA\ngamma')
    expect(merged.fieldConflicts).toEqual([
      { field: 'title', base: 'Draft', ours: 'Our title', theirs: 'Their title' },
      { field: 'tags', base: ['draft'], ours: ['draft', 'ours'], theirs: ['draft', 'theirs'] },
      {
        field: 'beneficiaries',
        base: [{ account: 'alice', weight: 500 }],
        ours: [{ account: 'carol', weight: 750 }],
        theirs: [{ account: 'bob', weight: 500 }]
      }
    ])
    expect(merged.draft).toEqual({
      title: 'Our title',
      body: 'ALPHA\nBETA\ngamma',
      tags: ['draft', 'ours'],
      beneficiaries: [{ account: 'carol', weight: 750 }]
    })
  })

  it('reports conflicts, defaults the base to the latest revision, and accepts revision objects', async () => {
    const baseRoom = await seededRoom({
      id: 'room-conflict',
      body: 'one\ntwo\nthree'
    })
    const them = await addRevision(baseRoom, { body: 'one\nTWO them\nthree' }, T0 + 10)
    const us = await addRevision(them, { body: 'one\nTWO us\nthree' }, T0 + 20)
    const merged = mergeRoomRevisions({
      room: us,
      oursRevision: us.revisions[2].id,
      theirsRevision: them.revisions[1].id,
      base: baseRoom.revisions[0].id
    })
    expect(merged.clean).toBe(false)
    expect(merged.conflicts).toEqual([{ start: 1, ours: 'TWO us', theirs: 'TWO them' }])
    expect(merged.text).toContain('<<<<<<< ours')
    expect(merged.draft.body).toBe(merged.text)

    const byObjects = mergeRoomRevisions({
      room: us,
      oursRevision: us.revisions[2],
      theirsRevision: them.revisions[1],
      base: baseRoom.revisions[0]
    })
    expect(byObjects).toEqual(merged)

    const defaultBase = mergeRoomRevisions({
      room: us,
      oursRevision: us.revisions[2].id,
      theirsRevision: them.revisions[1].id
    })
    expect(defaultBase.clean).toBe(true)
    expect(defaultBase.text).toBe(them.revisions[1].body)
    expect(defaultBase.draft.body).toBe(them.revisions[1].body)

    const resolvedBody = 'one\nTWO us\nthree'
    const resolvedRoom = await addRevision(us, {
      ...merged.draft,
      body: resolvedBody,
      author: 'carol'
    }, T0 + 30)
    expect(resolvedRoom.base.body).toBe(resolvedBody)
    expect(resolvedRoom.base.body).not.toContain('<<<<<<<')

    expect(syncCode(() => mergeRoomRevisions({
      room: us,
      oursRevision: 'missing',
      theirsRevision: them.revisions[1].id
    }))).toBe('not-found')
    expect(syncCode(() => mergeRoomRevisions({
      room: us,
      oursRevision: null,
      theirsRevision: them.revisions[1].id
    }))).toBe('invalid-input')
  })
})


describe('draft rooms: sealed .banksia-room bundles', () => {
  it('seals and opens a room with PBKDF2 defaults and hides plaintext', async () => {
    expect(ROOM_KDF_ITERATIONS).toBe(210000)
    const room = await sampleRoom()
    const bundle = await sealRoom({ room, passphrase: PASS })
    const envelope = JSON.parse(bundle)
    expect(envelope.format).toBe(ROOM_BUNDLE_FORMAT)
    expect(envelope.version).toBe(ROOM_BUNDLE_VERSION)
    expect(envelope.roomId).toBe(room.id)
    expect(envelope.kdf).toMatchObject({
      name: 'PBKDF2',
      hash: 'SHA-256',
      iterations: ROOM_KDF_ITERATIONS
    })
    expect(envelope.kdf.salt).toMatch(/^[A-Za-z0-9_-]+$/)
    expect(envelope.iv).toMatch(/^[A-Za-z0-9_-]+$/)
    expect(envelope.ct).toMatch(/^[A-Za-z0-9_-]+$/)
    expect(bundle).not.toContain('SECRET DRAFT TEXT')
    expect(bundle).not.toContain('Sealed room')
    expect(bundle).not.toContain('A private note')
    const opened = await openRoom({ bundle, passphrase: PASS })
    expect(opened).toEqual(room)
  })

  it('uses fresh salt and iv per seal and accepts parsed envelopes', async () => {
    const room = await sampleRoom('room-fresh')
    const one = JSON.parse(await sealRoom({ room, passphrase: PASS, iterations: ROOM_KDF_MIN_ITERATIONS }))
    const two = JSON.parse(await sealRoom({ room, passphrase: PASS, iterations: ROOM_KDF_MIN_ITERATIONS }))
    expect(one.kdf.salt).not.toBe(two.kdf.salt)
    expect(one.iv).not.toBe(two.iv)
    expect(one.ct).not.toBe(two.ct)
    expect(await openRoom({ bundle: one, passphrase: PASS })).toEqual(room)
    expect(await openRoom({ bundle: JSON.stringify(two), passphrase: PASS })).toEqual(room)
  })

  it('fails closed on wrong passphrase, tampering and AAD mismatch', async () => {
    const room = await sampleRoom('room-tamper')
    const bundle = await sealRoom({ room, passphrase: PASS, iterations: ROOM_KDF_MIN_ITERATIONS })
    const envelope = JSON.parse(bundle)
    await expect(openRoom({ bundle, passphrase: 'wrong passphrase' })).rejects.toMatchObject({ code: 'decrypt-failed' })

    const tampered = [
      { ...envelope, ct: flipBase64UrlChar(envelope.ct) },
      { ...envelope, iv: flipBase64UrlChar(envelope.iv) },
      { ...envelope, kdf: { ...envelope.kdf, salt: flipBase64UrlChar(envelope.kdf.salt) } },
      { ...envelope, kdf: { ...envelope.kdf, iterations: ROOM_KDF_MIN_ITERATIONS + 1 } },
      { ...envelope, roomId: 'room-other' }
    ]
    for (const variant of tampered) {
      expect(await openCode(JSON.stringify(variant))).toBe('decrypt-failed')
    }
    expect(await openCode(bundle)).toBe('ok')
  })

  it('validates envelope format, versions, kdf parameters and ciphertext sizes', async () => {
    const room = await sampleRoom('room-envelope')
    const bundle = await sealRoom({ room, passphrase: PASS, iterations: ROOM_KDF_MIN_ITERATIONS })
    const envelope = JSON.parse(bundle)

    expect(await openCode(JSON.stringify({ ...envelope, version: ROOM_BUNDLE_VERSION + 1 }))).toBe('unsupported-version')
    expect(await openCode(JSON.stringify({ ...envelope, version: '1' }))).toBe('unsupported-version')
    expect(await openCode(JSON.stringify({ ...envelope, format: 'other' }))).toBe('invalid-bundle')
    expect(await openCode(JSON.stringify({ ...envelope, roomId: 'bad id' }))).toBe('invalid-bundle')
    expect(await openCode(JSON.stringify({ ...envelope, roomId: '' }))).toBe('invalid-bundle')
    expect(await openCode(JSON.stringify({ ...envelope, kdf: null }))).toBe('invalid-bundle')
    expect(await openCode(JSON.stringify({ ...envelope, kdf: { ...envelope.kdf, name: 'scrypt' } }))).toBe('invalid-bundle')
    expect(await openCode(JSON.stringify({ ...envelope, kdf: { ...envelope.kdf, hash: 'SHA-1' } }))).toBe('invalid-bundle')

    const badIterations = [
      ROOM_KDF_MIN_ITERATIONS - 1,
      ROOM_KDF_MAX_ITERATIONS + 1,
      10000.5,
      '10000',
      null
    ]
    for (const iterations of badIterations) {
      expect(await openCode(JSON.stringify({
        ...envelope,
        kdf: { ...envelope.kdf, iterations }
      }))).toBe('invalid-bundle')
    }

    for (const kdf of [
      { ...envelope.kdf, salt: '***' },
      { ...envelope.kdf, salt: 'AA' },
      { ...envelope.kdf, salt: undefined }
    ]) {
      expect(await openCode(JSON.stringify({ ...envelope, kdf }))).toBe('invalid-bundle')
    }
    for (const iv of ['***', 'AAAA', 12, undefined]) {
      expect(await openCode(JSON.stringify({ ...envelope, iv }))).toBe('invalid-bundle')
    }
    for (const ct of ['***', 'AAAA', undefined]) {
      expect(await openCode(JSON.stringify({ ...envelope, ct }))).toBe('invalid-bundle')
    }

    for (const malformed of ['', '   ', '{bad json', '[]', 'null', null, [], 42]) {
      expect(await openCode(malformed)).toBe('invalid-bundle')
    }
    expect(await openCode('x'.repeat(MAX_ROOM_BUNDLE_BYTES + 1))).toBe('too-large')
    expect(await openCode(bundle)).toBe('ok')

    await expect(openRoom({ bundle, passphrase: '' })).rejects.toMatchObject({ code: 'invalid-input' })
    await expect(openRoom({ bundle })).rejects.toMatchObject({ code: 'invalid-input' })
    await expect(openRoom()).rejects.toMatchObject({ code: 'invalid-input' })
  })

  it('validates seal inputs and iteration bounds', async () => {
    const room = await sampleRoom('room-seal-input')
    await expect(sealRoom({ room, passphrase: '' })).rejects.toMatchObject({ code: 'invalid-input' })
    await expect(sealRoom({ room })).rejects.toMatchObject({ code: 'invalid-input' })
    for (const iterations of [
      ROOM_KDF_MIN_ITERATIONS - 1,
      ROOM_KDF_MAX_ITERATIONS + 1,
      10000.5,
      '10000',
      null
    ]) {
      await expect(sealRoom({ room, passphrase: PASS, iterations })).rejects.toMatchObject({ code: 'invalid-input' })
    }
  })

  it('requires an 8-character passphrase for new seals', async () => {
    const room = await sampleRoom('room-seal-passphrase')
    for (const passphrase of ['a', '1234567']) {
      await expect(sealRoom({
        room,
        passphrase,
        iterations: ROOM_KDF_MIN_ITERATIONS
      })).rejects.toMatchObject({ code: 'weak-passphrase' })
    }
    const bundle = await sealRoom({
      room,
      passphrase: '12345678',
      iterations: ROOM_KDF_MIN_ITERATIONS
    })
    expect(await openRoom({ bundle, passphrase: '12345678' })).toEqual(room)
  })

  it('rejects sealing oversized rooms and rooms with bad hashes', async () => {
    const bigBody = 'x'.repeat(MAX_ROOM_BODY_CHARS)
    const content = {
      title: 'Big',
      body: bigBody,
      tags: [],
      beneficiaries: []
    }
    const contentHash = await hashRoomContent(content)
    const bigRoom = normalizeRoom(rawRoom({
      id: 'room-big',
      base: content,
      revisions: Array.from({ length: MAX_ROOM_REVISIONS }, (_, i) => ({
        id: 'rev-' + i,
        author: 'alice',
        createdAt: T0 + i,
        ...content,
        contentHash
      }))
    }), T0)
    expect(bigRoom.revisions).toHaveLength(MAX_ROOM_REVISIONS)
    await expect(sealRoom({
      room: bigRoom,
      passphrase: PASS,
      iterations: ROOM_KDF_MIN_ITERATIONS
    })).rejects.toMatchObject({ code: 'too-large' })

    const room = await seededRoom()
    const badRoom = {
      ...room,
      revisions: [{ ...room.revisions[0], contentHash: 'b'.repeat(64) }]
    }
    await expect(sealRoom({
      room: badRoom,
      passphrase: PASS,
      iterations: ROOM_KDF_MIN_ITERATIONS
    })).rejects.toMatchObject({ code: 'hash-mismatch' })
  })
})

describe('draft rooms: storage and file helpers', () => {
  it('reads and writes rooms sorted by newest update', async () => {
    const storage = memoryStorage()
    expect(readRooms(storage)).toEqual([])
    expect(readRooms(null)).toEqual([])
    const oldRoom = await seededRoom({ id: 'room-old' }, T0)
    const newRoom = await seededRoom({ id: 'room-new', body: 'fresh' }, T0 + 5000)
    expect(writeRooms(storage, [oldRoom, newRoom], T0 + 6000)).toBe(true)
    expect(readRooms(storage, T0)).toEqual([newRoom, oldRoom])
    expect(readRooms(storage).map(room => room.id)).toEqual(['room-new', 'room-old'])
  })

  it('skips corrupt stored entries and resets unreadable JSON', async () => {
    const storage = memoryStorage()
    storage.setItem(ROOM_STORAGE_KEY, '{not json')
    expect(readRooms(storage)).toEqual([])
    expect(storage.getItem(ROOM_STORAGE_KEY)).toBeNull()

    const valid = await seededRoom({ id: 'room-valid' })
    const legacy = rawRoom({
      id: 'room-legacy',
      title: 'Legacy',
      updatedAt: T0 - 1000
    })
    storage.setItem(ROOM_STORAGE_KEY, JSON.stringify({
      version: ROOM_VERSION,
      savedAt: T0,
      rooms: [
        valid,
        { v: 1, id: 'bad id' },
        rawRoom({ id: 'room-future', v: 2 }),
        legacy,
        null
      ]
    }))
    const rooms = readRooms(storage, T0)
    expect(rooms.map(room => room.id)).toEqual(['room-valid', 'room-legacy'])
  })

  it('caps stored rooms at the maximum and clears storage for an empty list', async () => {
    const storage = memoryStorage()
    const many = Array.from({ length: MAX_ROOMS + 2 }, (_, i) => rawRoom({
      id: 'room-' + i,
      updatedAt: T0 + i
    }))
    expect(writeRooms(storage, many, T0 + 100)).toBe(true)
    const ids = readRooms(storage).map(room => room.id)
    expect(ids).toHaveLength(MAX_ROOMS)
    expect(ids[0]).toBe('room-' + (MAX_ROOMS + 1))
    expect(ids[ids.length - 1]).toBe('room-2')
    expect(writeRooms(storage, [], T0 + 200)).toBe(true)
    expect(storage.getItem(ROOM_STORAGE_KEY)).toBeNull()

    const valid = await seededRoom({ id: 'room-valid' })
    expect(writeRooms(null, [valid])).toBe(false)
  })

  it('upserts, replaces and removes rooms without mutating inputs', async () => {
    const a = await seededRoom({ id: 'room-a' }, T0)
    const b = await seededRoom({ id: 'room-b' }, T0 + 10)
    const updatedA = updateRoomMeta(a, { title: 'Updated A' }, T0 + 20)
    const list = upsertRoom([a], b)
    expect(list.map(room => room.id)).toEqual(['room-b', 'room-a'])
    const replaced = upsertRoom(list, updatedA)
    expect(replaced).toHaveLength(2)
    expect(replaced[0].id).toBe('room-a')
    expect(replaced.find(room => room.id === 'room-a').title).toBe('Updated A')
    expect(replaced.find(room => room.id === 'room-b').title).toBe('Test room')
    expect(removeRoomById(replaced, 'room-a').map(room => room.id)).toEqual(['room-b'])
    expect(replaced).toHaveLength(2)
  })

  it('builds safe bundle file names', () => {
    expect(roomBundleFileName({ title: 'My Draft: Café #1' })).toBe('my-draft-cafe-1' + ROOM_FILE_EXTENSION)
    expect(roomBundleFileName('  Hello   World!  ')).toBe('hello-world' + ROOM_FILE_EXTENSION)
    expect(roomBundleFileName({ title: '' })).toBe('draft-room' + ROOM_FILE_EXTENSION)
    expect(roomBundleFileName('')).toBe('draft-room' + ROOM_FILE_EXTENSION)
    expect(roomBundleFileName({ title: 'a'.repeat(100) })).toBe('a'.repeat(60) + ROOM_FILE_EXTENSION)
    expect(downloadRoomBundle('', 'x')).toBe(false)
    expect(downloadRoomBundle(null)).toBe(false)
  })

  it('reads bundle files with size and emptiness checks', async () => {
    const bundle = '{"format":"banksia-room"}'
    expect(await readRoomBundleFile({
      size: bundle.length,
      text: async () => bundle
    })).toBe(bundle)

    await expect(readRoomBundleFile(null)).rejects.toMatchObject({ code: 'invalid-input' })
    await expect(readRoomBundleFile({ size: 0 })).rejects.toMatchObject({ code: 'invalid-input' })
    await expect(readRoomBundleFile({
      size: MAX_ROOM_BUNDLE_BYTES + 1,
      text: async () => bundle
    })).rejects.toMatchObject({ code: 'too-large' })
    await expect(readRoomBundleFile({
      size: 2,
      text: async () => '   '
    })).rejects.toMatchObject({ code: 'invalid-bundle' })
    await expect(readRoomBundleFile({
      size: 2,
      text: async () => ''
    })).rejects.toMatchObject({ code: 'invalid-bundle' })
    await expect(readRoomBundleFile({
      size: 1,
      text: async () => { throw new Error('disk') }
    })).rejects.toMatchObject({ code: 'invalid-bundle' })
  })
})
