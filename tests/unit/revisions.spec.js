import DiffMatchPatch from 'diff-match-patch'
import { describe, expect, it, vi } from 'vitest'
import {
  buildRevisions,
  computeRevisionDiff,
  fetchPostRevisions,
  fetchRevisionHistory,
  revisionEditReason,
  revisionHistoryErrorMessage
} from 'src/services/hive/revisions'

const BASE_BODY = 'Hello world\nsecond line'

function patchFor (before, after) {
  const dmp = new DiffMatchPatch()
  return dmp.patch_toText(dmp.patch_make(before, after))
}

function operation (body, { id = '1', title = 'Title', metadata = {}, permlink = 'a-post', author = 'alice', timestamp = '2026-01-01T00:00:00', block = 100 } = {}) {
  return {
    operation_id: id,
    block,
    trx_id: 'trx-' + id,
    trx_in_block: 0,
    op_pos: 0,
    timestamp,
    op_type: 'comment_operation',
    op: {
      type: 'comment_operation',
      value: {
        author,
        permlink,
        parent_author: '',
        parent_permlink: 'hive-1',
        title,
        body,
        json_metadata: typeof metadata === 'string' ? metadata : JSON.stringify(metadata)
      }
    }
  }
}

describe('comment revision reconstruction', () => {
  it('reconstructs a patched edit and verifies it against the current post', () => {
    const editedBody = 'Hello there\nsecond line'
    const operations = [
      operation(BASE_BODY, { id: '1', block: 100 }),
      operation(patchFor(BASE_BODY, editedBody), {
        id: '2',
        block: 110,
        timestamp: '2026-01-02T00:00:00',
        metadata: { banksia: { edit_reason: ' Fix greeting ' } }
      })
    ]

    const history = buildRevisions(operations, {
      expectedBody: editedBody,
      expectedTitle: 'Title'
    })

    expect(history.versions).toHaveLength(2)
    expect(history.versions[0].body).toBe(BASE_BODY)
    expect(history.versions[1].body).toBe(editedBody)
    expect(history.versions[1].reconstructedFrom).toBe('patch')
    expect(history.versions[1].editReason).toBe('Fix greeting')
    expect(history.versions[1].bodyChanged).toBe(true)
    expect(history.versions[1].titleChanged).toBe(false)
    expect(history.verification).toEqual({ checked: true, matches: true, reason: 'match' })
  })

  it('reports a mismatch instead of pretending an unreconstructed patch matches', () => {
    const operations = [operation('Current body', { id: '1' })]

    const history = buildRevisions(operations, {
      expectedBody: 'A different body',
      expectedTitle: 'Title'
    })

    expect(history.verification).toEqual({ checked: true, matches: false, reason: 'mismatch' })
  })

  it('rejects patch operations that do not apply cleanly', () => {
    const operations = [
      operation('Hello world', { id: '1' }),
      operation('@@ -1,1 +1,1 @@\n-Not in the post\n+Changed', { id: '2' })
    ]

    let error
    try {
      buildRevisions(operations)
    } catch (caught) {
      error = caught
    }
    expect(error).toMatchObject({ code: 'reconstruction' })
  })

  it('rejects a first operation that is only a patch', () => {
    const operations = [operation(patchFor(BASE_BODY, 'Edited'))]
    let error
    try {
      buildRevisions(operations)
    } catch (caught) {
      error = caught
    }
    expect(error).toMatchObject({ code: 'reconstruction' })
  })

  it('reads only the Banksia edit reason', () => {
    expect(revisionEditReason({ banksia: { edit_reason: '  Fixed a typo  ' } })).toBe('Fixed a typo')
    expect(revisionEditReason({ tags: ['hive-1'] })).toBe('')
    expect(revisionEditReason(null)).toBe('')
  })
})

describe('revision diff rendering', () => {
  it('returns no change for identical bodies', () => {
    expect(computeRevisionDiff('one\ntwo', 'one\ntwo')).toEqual({
      lines: [],
      added: 0,
      removed: 0,
      changed: false
    })
  })

  it('marks added and removed lines and collapses long unchanged sections', () => {
    const before = Array.from({ length: 20 }, (_, index) => 'line ' + (index + 1)).join('\n')
    const after = before.replace('line 2\n', 'line two\n').replace('line 19', 'line nineteen')

    const diff = computeRevisionDiff(before, after)

    expect(diff.changed).toBe(true)
    expect(diff.added).toBe(2)
    expect(diff.removed).toBe(2)
    expect(diff.lines.some(line => line.op === 'remove' && line.text === 'line 2')).toBe(true)
    expect(diff.lines.some(line => line.op === 'add' && line.text === 'line two')).toBe(true)
    expect(diff.lines.some(line => line.op === 'gap' && line.count > 0)).toBe(true)
  })
})

describe('revision history fetching', () => {
  it('fetches and builds a verified history from the HAFBE comments endpoint', async () => {
    const editedBody = 'Edited body'
    const permlink = 'fetch-success-' + Date.now()
    const fetchImpl = vi.fn(async (url) => {
      expect(url).toContain('/accounts/alice/operations/comments/' + permlink)
      expect(url).toContain('operation-types=1')
      expect(url).toContain('direction=asc')
      return {
        ok: true,
        json: async () => ({
          total_operations: 2,
          total_pages: 1,
          operations_result: [
            operation(BASE_BODY, { id: '1', permlink }),
            operation(patchFor(BASE_BODY, editedBody), { id: '2', permlink, timestamp: '2026-01-02T00:00:00' })
          ]
        })
      }
    })

    const history = await fetchPostRevisions('alice', permlink, {
      fetchImpl,
      expectedBody: editedBody,
      expectedTitle: 'Title'
    })

    expect(fetchImpl).toHaveBeenCalledTimes(1)
    expect(history.versions).toHaveLength(2)
    expect(history.versions[1].body).toBe(editedBody)
    expect(history.totalOperations).toBe(2)
    expect(history.truncated).toBe(false)
    expect(history.verification).toMatchObject({ checked: true, matches: true, reason: 'match' })
  })

  it('follows paginated operation results', async () => {
    const permlink = 'fetch-pages-' + Date.now()
    const fetchImpl = vi.fn(async (url) => {
      const page = url.includes('page=2') ? 2 : 1
      return {
        ok: true,
        json: async () => ({
          total_operations: 2,
          total_pages: 2,
          operations_result: [
            operation(page === 1 ? 'First body' : 'Second body', { id: String(page), permlink })
          ]
        })
      }
    })

    const history = await fetchPostRevisions('alice', permlink, { fetchImpl })

    expect(fetchImpl).toHaveBeenCalledTimes(2)
    expect(fetchImpl.mock.calls[1][0]).toContain('page=2')
    expect(history.versions.map(version => version.body)).toEqual(['First body', 'Second body'])
    expect(history.totalOperations).toBe(2)
  })

  it('requires an author and permlink', async () => {
    await expect(fetchRevisionHistory('', 'a-post')).rejects.toMatchObject({ code: 'request' })
  })

  it('maps an unavailable index into an explicit, retryable error', async () => {
    const fetchImpl = vi.fn().mockResolvedValue({ ok: false, status: 503 })
    let error
    try {
      await fetchRevisionHistory('alice', 'error-' + Date.now(), { fetchImpl })
    } catch (caught) {
      error = caught
    }

    expect(error).toMatchObject({ code: 'response' })
    expect(revisionHistoryErrorMessage(error)).toContain('unexpected response')
  })

  it('maps a network failure without claiming the post has no edits', async () => {
    const fetchImpl = vi.fn().mockRejectedValue(new TypeError('fetch failed'))
    let error
    try {
      await fetchRevisionHistory('alice', 'network-' + Date.now(), { fetchImpl })
    } catch (caught) {
      error = caught
    }

    expect(error).toMatchObject({ code: 'network' })
    expect(revisionHistoryErrorMessage(error)).toContain('Could not reach')
    expect(revisionHistoryErrorMessage(error)).not.toContain('never edited')
  })
})
