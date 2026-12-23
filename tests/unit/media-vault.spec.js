import { describe, expect, it } from 'vitest'
import {
  MediaVaultError,
  addMedia,
  addUsage,
  computeFileHash,
  copySnippet,
  createMemoryMediaAdapter,
  deleteMedia,
  exportRightsManifest,
  getMedia,
  insertMarkdown,
  listMedia,
  mediaHealthAudit,
  normalizeMediaMetadata,
  removeUsage,
  repairMediaMetadata,
  repairStoredMediaMetadata,
  updateMediaMetadata
} from '../../src/services/media/mediaVault'

const NOW = 1777000000000

function makeFile (content, name = 'sample.png', type = 'image/png') {
  return new File([content], name, { type })
}

function bytes (size, fill = 7) {
  return new Uint8Array(size).fill(fill)
}

function rawRecord (overrides = {}) {
  return {
    id: 'healthy',
    version: 1,
    filename: 'healthy.png',
    mime: 'image/png',
    size: 100,
    sha256: 'a'.repeat(64),
    alt: 'Healthy alt',
    credit: 'Team',
    license: 'CC BY 4.0',
    licenseUrl: '',
    sourceUrl: '',
    notes: '',
    createdAt: 1000,
    updatedAt: 1000,
    tags: [],
    usages: [{ note: 'Homepage', addedAt: 1000 }],
    ...overrides
  }
}

describe('computeFileHash', () => {
  it('computes deterministic SHA-256 hashes for files, bytes and strings', async () => {
    const abcHash = 'ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad'
    const emptyHash = 'e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855'

    expect(await computeFileHash('abc')).toBe(abcHash)
    expect(await computeFileHash('')).toBe(emptyHash)
    expect(await computeFileHash(bytes(3))).toHaveLength(64)

    const utf8 = new TextEncoder().encode('abc')
    expect(await computeFileHash(utf8)).toBe(abcHash)
    expect(await computeFileHash(utf8.buffer)).toBe(abcHash)

    const fileHash = await computeFileHash(makeFile('abc', 'one.txt', 'text/plain'))
    expect(fileHash).toBe(abcHash)
    expect(await computeFileHash(makeFile('abc', 'two.txt', 'text/plain'))).toBe(fileHash)
  })

  it('rejects values that are not files or bytes', async () => {
    await expect(computeFileHash(null)).rejects.toMatchObject({ code: 'invalid' })
    await expect(computeFileHash(42)).rejects.toMatchObject({ code: 'invalid' })
  })
})

describe('addMedia and vault storage', () => {
  it('stores the original blob with normalised metadata and supports list, get and delete', async () => {
    const adapter = createMemoryMediaAdapter()
    const file = makeFile('cover bytes', 'Cover.PNG', 'image/png')
    const metadata = {
      filename: '  cover.png  ',
      alt: '  Cover\tphoto  ',
      credit: '  Maker  ',
      license: '  CC BY 4.0  ',
      licenseUrl: 'https://creativecommons.org/licenses/by/4.0/',
      sourceUrl: 'javascript:alert(1)',
      notes: 'Line one\r\nLine two',
      tags: ['Cover', 'cover', 'hero image'],
      width: 1200.9
    }

    const result = await addMedia(file, metadata, { adapter, now: NOW })
    const { record } = result

    expect(result).toEqual({ record, duplicateOf: null, warnings: [] })
    expect(record.id).toMatch(/^media-/)
    expect(record).toMatchObject({
      version: 1,
      filename: 'cover.png',
      mime: 'image/png',
      size: 11,
      sha256: await computeFileHash(file),
      alt: 'Cover photo',
      credit: 'Maker',
      license: 'CC BY 4.0',
      licenseUrl: 'https://creativecommons.org/licenses/by/4.0/',
      sourceUrl: '',
      notes: 'Line one\nLine two',
      createdAt: NOW,
      updatedAt: NOW,
      tags: ['cover', 'hero-image'],
      width: 1200,
      usages: []
    })

    const items = await listMedia(adapter)
    expect(items).toEqual([record])

    const loaded = await getMedia(record.id, adapter)
    expect(loaded).toEqual({ ...record, blob: file })

    expect(await deleteMedia(record.id, adapter)).toBe(true)
    expect(await getMedia(record.id, adapter)).toBeNull()
    expect(await deleteMedia(record.id, adapter)).toBe(false)
    expect(await listMedia(adapter)).toEqual([])
  })

  it('rejects empty, unsupported, HEIC, oversized, quota and record-limit files', async () => {
    const adapter = createMemoryMediaAdapter()

    await expect(
      addMedia(makeFile('', 'empty.png', 'image/png'), {}, adapter)
    ).rejects.toMatchObject({ code: 'empty' })

    await expect(
      addMedia(makeFile('MZ', 'tool.exe', 'application/x-msdownload'), {}, adapter)
    ).rejects.toMatchObject({ code: 'unsupported' })

    await expect(
      addMedia(makeFile('notes', 'notes.txt', ''), {}, adapter)
    ).rejects.toMatchObject({ code: 'unsupported' })

    await expect(
      addMedia(makeFile('heic bytes', 'photo.heic', 'image/heic'), {}, adapter)
    ).rejects.toMatchObject({ code: 'unsupported' })

    await expect(
      addMedia(makeFile(bytes(20), 'large.png', 'image/png'), {}, {
        adapter,
        limits: { maxFileBytes: 16 }
      })
    ).rejects.toMatchObject({ code: 'too-large' })

    const quotaAdapter = createMemoryMediaAdapter()
    await addMedia(makeFile(bytes(60), 'first.png', 'image/png'), {}, {
      adapter: quotaAdapter,
      limits: { maxFileBytes: 1000, maxTotalBytes: 100 },
      now: NOW
    })
    const quotaError = await addMedia(makeFile(bytes(60, 2), 'second.png', 'image/png'), {}, {
      adapter: quotaAdapter,
      limits: { maxFileBytes: 1000, maxTotalBytes: 100 },
      now: NOW + 1
    }).catch(error => error)
    expect(quotaError).toBeInstanceOf(MediaVaultError)
    expect(quotaError.code).toBe('quota')
    expect(quotaError.message).toMatch(/quota/i)
    expect(await listMedia(quotaAdapter)).toHaveLength(1)

    const limitAdapter = createMemoryMediaAdapter()
    await addMedia(makeFile(bytes(8, 1), 'one.png', 'image/png'), {}, {
      adapter: limitAdapter,
      limits: { maxRecords: 1 },
      now: NOW
    })
    await expect(
      addMedia(makeFile(bytes(8, 2), 'two.png', 'image/png'), {}, {
        adapter: limitAdapter,
        limits: { maxRecords: 1 },
        now: NOW + 1
      })
    ).rejects.toMatchObject({ code: 'limit' })
    expect(await listMedia(limitAdapter)).toHaveLength(1)

    const pdfAdapter = createMemoryMediaAdapter()
    const pdf = await addMedia(makeFile('%PDF-1.4', 'brief.pdf', 'application/pdf'), {
      alt: 'Brief',
      credit: 'Team',
      license: 'CC BY 4.0'
    }, { adapter: pdfAdapter, now: NOW })
    expect(pdf.record.mime).toBe('application/pdf')
  })

  it('surfaces adapter failures as MediaVaultError storage errors', async () => {
    const adapter = {
      list: async () => { throw new Error('IndexedDB unavailable') },
      get: async () => { throw new Error('IndexedDB unavailable') },
      put: async () => { throw new Error('IndexedDB unavailable') },
      delete: async () => { throw new Error('IndexedDB unavailable') }
    }

    const error = await listMedia(adapter).catch(caught => caught)
    expect(error).toBeInstanceOf(MediaVaultError)
    expect(error.code).toBe('storage')

    await expect(getMedia('missing', adapter)).rejects.toMatchObject({ code: 'storage' })
    await expect(addMedia(makeFile('bytes', 'a.png', 'image/png'), {}, adapter)).rejects.toMatchObject({ code: 'storage' })
  })
})

describe('normalizeMediaMetadata and metadata updates', () => {
  it('normalises messy metadata without inventing rights fields', () => {
    const normalized = normalizeMediaMetadata({
      id: '  item-1  ',
      filename: '  a\u0000b.png ',
      mime: 'IMAGE/JPG',
      size: 123.9,
      sha256: 'A'.repeat(64),
      alt: '  alt\ttext ',
      credit: ' Me ',
      license: ' CC BY 4.0 ',
      licenseUrl: 'javascript:alert(1)',
      sourceUrl: 'https://example.com/photo',
      notes: ' line 1\r\nline 2 ',
      width: 1200.7,
      height: -2,
      tags: ['Cover', 'cover', 'hero image', ''],
      usages: [
        { note: 'Homepage', url: 'javascript:alert(1)', addedAt: 50 },
        { url: 'https://example.com/use', note: 'Post' },
        'Plain note',
        {}
      ],
      createdAt: 1000,
      updatedAt: 500
    }, { now: 2000 })

    expect(normalized).toEqual({
      version: 1,
      id: 'item-1',
      filename: 'ab.png',
      mime: 'image/jpeg',
      size: 123,
      sha256: 'a'.repeat(64),
      alt: 'alt text',
      credit: 'Me',
      license: 'CC BY 4.0',
      licenseUrl: '',
      sourceUrl: 'https://example.com/photo',
      notes: 'line 1\nline 2',
      createdAt: 1000,
      updatedAt: 1000,
      tags: ['cover', 'hero-image'],
      usages: [
        { note: 'Homepage', addedAt: 50 },
        { note: 'Post', addedAt: 2000, url: 'https://example.com/use' },
        { note: 'Plain note', addedAt: 2000 }
      ],
      width: 1200
    })

    expect(normalizeMediaMetadata(null)).toBeNull()
    expect(normalizeMediaMetadata([])).toBeNull()
    expect(normalizeMediaMetadata({ filename: 'no-id.png' })).toBeNull()
    expect(normalizeMediaMetadata({ id: 'old', version: 99 })).toBeNull()
  })

  it('updates editable metadata while preserving identity, hash, original blob and usages', async () => {
    const adapter = createMemoryMediaAdapter()
    const file = makeFile('original bytes', 'original.png', 'image/png')
    const { record } = await addMedia(file, {
      filename: 'original.png',
      alt: 'Old alt',
      credit: 'Old credit',
      license: 'CC BY 4.0',
      sourceUrl: 'https://example.com/orig.png',
      tags: ['old'],
      usages: [{ note: 'Original use', addedAt: 900 }]
    }, { adapter, now: NOW })

    const updated = await updateMediaMetadata(record.id, {
      alt: ' New alt ',
      credit: 'New credit',
      license: 'CC BY-SA 4.0',
      licenseUrl: 'https://creativecommons.org/licenses/by-sa/4.0/',
      sourceUrl: 'javascript:alert(1)',
      notes: 'Line one\r\nLine two',
      tags: ['Fresh tag', 'fresh-tag'],
      width: 800.9,
      height: 600,
      id: 'hijacked',
      sha256: '0'.repeat(64),
      size: 1,
      mime: 'text/plain',
      createdAt: 5,
      updatedAt: 5
    }, { adapter, now: NOW + 1000 })

    expect(updated).toMatchObject({
      version: 1,
      id: record.id,
      filename: 'original.png',
      mime: 'image/png',
      size: 14,
      sha256: record.sha256,
      alt: 'New alt',
      credit: 'New credit',
      license: 'CC BY-SA 4.0',
      licenseUrl: 'https://creativecommons.org/licenses/by-sa/4.0/',
      sourceUrl: '',
      notes: 'Line one\nLine two',
      tags: ['fresh-tag'],
      width: 800,
      height: 600,
      createdAt: NOW,
      updatedAt: NOW + 1000,
      usages: [{ note: 'Original use', addedAt: 900 }]
    })
    expect(await listMedia(adapter)).toEqual([updated])

    const loaded = await getMedia(record.id, adapter)
    expect(loaded.blob).toBe(file)
    expect(loaded.blob.size).toBe(14)

    await expect(
      updateMediaMetadata('missing-id', { alt: 'Nope' }, { adapter, now: NOW + 2000 })
    ).rejects.toMatchObject({ code: 'not-found' })
  })

  it('repairs metadata only through an explicit patch and keeps missing rights empty', () => {
    const broken = {
      id: 'm1',
      version: 1,
      filename: 'a.png',
      mime: 'image/png',
      size: 10,
      sha256: 'f'.repeat(64),
      alt: '',
      credit: '',
      license: '',
      createdAt: 1000,
      updatedAt: 1000
    }

    const repaired = repairMediaMetadata(broken, {
      alt: 'Now described',
      credit: 'Maker',
      license: 'CC BY 4.0',
      id: 'hijack',
      sha256: '0'.repeat(64),
      createdAt: 5
    }, { now: 3000 })

    expect(repaired).toMatchObject({
      id: 'm1',
      filename: 'a.png',
      sha256: 'f'.repeat(64),
      alt: 'Now described',
      credit: 'Maker',
      license: 'CC BY 4.0',
      createdAt: 1000,
      updatedAt: 3000,
      usages: []
    })

    const untouched = repairMediaMetadata(broken, {}, { now: 4000 })
    expect(untouched.alt).toBe('')
    expect(untouched.credit).toBe('')
    expect(untouched.license).toBe('')
    expect(untouched.updatedAt).toBe(1000)

    expect(repairMediaMetadata({ ...broken, version: 2 }, { alt: 'No' })).toBeNull()
  })

  it('warns about duplicate hashes without discarding either original', async () => {
    const adapter = createMemoryMediaAdapter()
    const firstFile = makeFile('duplicate-content', 'first.png', 'image/png')
    const secondFile = makeFile('duplicate-content', 'second.png', 'image/png')

    const first = await addMedia(firstFile, {
      alt: 'First',
      credit: 'Team',
      license: 'CC BY 4.0',
      usages: [{ note: 'Homepage' }]
    }, { adapter, now: NOW })
    const second = await addMedia(secondFile, {
      alt: 'Second',
      credit: 'Team',
      license: 'CC BY 4.0',
      usages: [{ note: 'Post' }]
    }, { adapter, now: NOW + 1000 })

    expect(first.warnings).toEqual([])
    expect(first.duplicateOf).toBeNull()
    expect(second.record.sha256).toBe(first.record.sha256)
    expect(second.duplicateOf).toBe(first.record.id)
    expect(second.warnings).toHaveLength(1)
    expect(second.warnings[0]).toContain('SHA-256')
    expect(second.warnings[0]).toContain('first.png')

    const items = await listMedia(adapter)
    expect(items).toHaveLength(2)
    expect(items.map(item => item.sha256)).toEqual([first.record.sha256, first.record.sha256])
    expect((await getMedia(first.record.id, adapter)).blob).toBe(firstFile)
    expect((await getMedia(second.record.id, adapter)).blob).toBe(secondFile)

    const audit = mediaHealthAudit([first.record, second.record], { now: NOW + 2000 })
    const duplicates = audit.issues.filter(issue => issue.code === 'duplicate-hash')
    expect(duplicates).toHaveLength(1)
    expect(duplicates[0]).toMatchObject({
      mediaId: second.record.id,
      filename: 'second.png',
      relatedId: first.record.id
    })

    const unique = await addMedia(makeFile('unique-content', 'unique.png', 'image/png'), {
      alt: 'Unique',
      credit: 'Team',
      license: 'CC BY 4.0'
    }, { adapter, now: NOW + 3000 })
    expect(unique.duplicateOf).toBeNull()
    expect(unique.warnings).toEqual([])
  })
})

describe('usage tracking', () => {
  it('adds, normalises and removes usage entries with validation', async () => {
    const adapter = createMemoryMediaAdapter()
    const file = makeFile('hero bytes', 'hero.png', 'image/png')
    const { record } = await addMedia(file, {
      alt: 'Hero',
      credit: 'Team',
      license: 'CC BY 4.0'
    }, { adapter, now: NOW })
    const id = record.id

    let next = await addUsage(id, {
      url: 'https://example.com/use',
      note: 'Hero image'
    }, { adapter, now: NOW + 1000 })
    expect(next.usages).toEqual([{
      note: 'Hero image',
      addedAt: NOW + 1000,
      url: 'https://example.com/use'
    }])
    expect(next.updatedAt).toBe(NOW + 1000)

    next = await addUsage(id, 'Article footer', { adapter, now: NOW + 2000 })
    expect(next.usages).toEqual([
      { note: 'Hero image', addedAt: NOW + 1000, url: 'https://example.com/use' },
      { note: 'Article footer', addedAt: NOW + 2000 }
    ])

    await expect(
      addUsage(id, { note: '   ' }, { adapter, now: NOW + 2500 })
    ).rejects.toMatchObject({ code: 'invalid' })
    await expect(
      addUsage(id, { url: 'javascript:alert(1)', note: 'Unsafe' }, { adapter, now: NOW + 2500 })
    ).rejects.toMatchObject({ code: 'invalid' })
    expect((await getMedia(id, adapter)).usages).toHaveLength(2)

    next = await removeUsage(id, 0, { adapter, now: NOW + 3000 })
    expect(next.usages).toEqual([{ note: 'Article footer', addedAt: NOW + 2000 }])
    expect(next.updatedAt).toBe(NOW + 3000)

    await addUsage(id, { note: 'Social post' }, { adapter, now: NOW + 4000 })
    next = await removeUsage(id, { note: 'Social post' }, { adapter, now: NOW + 5000 })
    expect(next.usages).toEqual([{ note: 'Article footer', addedAt: NOW + 2000 }])
    expect(next.updatedAt).toBe(NOW + 5000)

    await expect(
      removeUsage(id, 5, { adapter, now: NOW + 6000 })
    ).rejects.toMatchObject({ code: 'not-found' })

    const loaded = await getMedia(id, adapter)
    expect(loaded.blob).toBe(file)
    expect(loaded.usages).toEqual([{ note: 'Article footer', addedAt: NOW + 2000 }])
  })
})

describe('mediaHealthAudit', () => {
  it('reports missing rights, duplicate hashes, oversized files, missing usages and broken metadata', () => {
    const healthy = rawRecord()
    const missing = rawRecord({
      id: 'missing',
      filename: 'missing.png',
      sha256: 'b'.repeat(64),
      alt: '',
      credit: '',
      license: '',
      usages: []
    })
    const duplicate = rawRecord({
      id: 'dup',
      filename: 'dup.png',
      usages: [{ note: 'Post', addedAt: 1000 }]
    })
    const oversized = rawRecord({
      id: 'oversized',
      filename: 'oversized.png',
      sha256: 'c'.repeat(64),
      size: 4096
    })
    const broken = {
      id: 'broken',
      version: 99,
      filename: 'broken.png',
      mime: 'image/png',
      size: 100,
      sha256: 'd'.repeat(64)
    }

    const audit = mediaHealthAudit([healthy, missing, duplicate, oversized, broken], {
      limits: { maxFileBytes: 1024 },
      now: 5000
    })

    expect(audit.checked).toBe(5)
    expect(audit.healthy).toBe(false)
    expect(audit.counts).toEqual({
      total: 5,
      issues: 7,
      missingAlt: 1,
      missingCredit: 1,
      missingLicense: 1,
      duplicateHash: 1,
      oversized: 1,
      missingUsages: 1,
      brokenMetadata: 1
    })
    expect(audit.issues).toHaveLength(7)

    expect(audit.issues.filter(issue => issue.mediaId === 'healthy')).toEqual([])
    expect(audit.issues.filter(issue => issue.mediaId === 'missing').map(issue => issue.code)).toEqual([
      'missing-alt',
      'missing-credit',
      'missing-license',
      'missing-usages'
    ])

    const duplicateIssue = audit.issues.find(issue => issue.code === 'duplicate-hash')
    expect(duplicateIssue).toMatchObject({
      severity: 'warning',
      mediaId: 'dup',
      filename: 'dup.png',
      relatedId: 'healthy'
    })

    const oversizedIssue = audit.issues.find(issue => issue.code === 'oversized')
    expect(oversizedIssue).toMatchObject({
      severity: 'error',
      mediaId: 'oversized',
      filename: 'oversized.png'
    })
    expect(oversizedIssue.message).toContain('1.0 KB')

    const brokenIssue = audit.issues.find(issue => issue.code === 'broken-metadata')
    expect(brokenIssue).toMatchObject({
      severity: 'error',
      mediaId: 'broken',
      filename: 'broken.png'
    })
  })

  it('treats an empty vault as healthy', () => {
    expect(mediaHealthAudit([], {})).toEqual({
      checked: 0,
      healthy: true,
      issues: [],
      counts: {
        total: 0,
        issues: 0,
        missingAlt: 0,
        missingCredit: 0,
        missingLicense: 0,
        duplicateHash: 0,
        oversized: 0,
        missingUsages: 0,
        brokenMetadata: 0
      }
    })
  })

  it('preserves corrupt and future records through list, get, audit, repair and delete', async () => {
    const adapter = createMemoryMediaAdapter()
    const corrupt = {
      id: 'corrupt',
      version: 1,
      filename: 'corrupt.png',
      mime: 'image/png',
      size: 20,
      sha256: 'not-a-hash',
      alt: 'Kept alt',
      credit: 'Kept credit',
      license: 'CC BY 4.0',
      licenseUrl: '',
      sourceUrl: '',
      notes: '',
      createdAt: NOW - 100,
      updatedAt: NOW - 100,
      tags: [],
      usages: [{ note: 'Old usage', addedAt: NOW - 100 }]
    }
    const future = {
      ...rawRecord({
        id: 'future',
        filename: 'future.png',
        createdAt: NOW - 50,
        updatedAt: NOW - 50
      }),
      version: 99
    }
    await adapter.put(corrupt)
    await adapter.put(future, new Blob(['future original']))

    const added = await addMedia(makeFile(bytes(20, 5), 'healthy.png', 'image/png'), {
      alt: 'Healthy',
      credit: 'Team',
      license: 'CC BY 4.0',
      usages: [{ note: 'Post', addedAt: NOW }]
    }, { adapter, now: NOW, limits: { maxRecords: 3 } })

    const listed = await listMedia({ adapter })
    expect(listed.map(item => item.id).sort()).toEqual(['corrupt', 'future', added.record.id].sort())
    const corruptItem = listed.find(item => item.id === 'corrupt')
    expect(corruptItem).toMatchObject({
      status: 'broken',
      version: 1,
      filename: 'corrupt.png',
      alt: 'Kept alt'
    })
    expect(corruptItem.problems).toContain('SHA-256 hash is missing or invalid.')
    expect(corruptItem.raw).toEqual(corrupt)

    const futureItem = listed.find(item => item.id === 'future')
    expect(futureItem).toMatchObject({
      status: 'unsupported',
      version: 99,
      filename: 'future.png',
      alt: 'Healthy alt',
      raw: future
    })
    expect(futureItem.problems[0]).toContain('Record version 99')

    expect(await getMedia('corrupt', { adapter })).toMatchObject({
      status: 'broken',
      filename: 'corrupt.png',
      blob: null
    })
    const loadedFuture = await getMedia('future', { adapter })
    expect(loadedFuture).toMatchObject({ status: 'unsupported', version: 99 })
    expect(loadedFuture.blob).toBeInstanceOf(Blob)

    const audit = mediaHealthAudit(listed, { now: NOW, limits: { maxFileBytes: 1024 } })
    expect(audit.counts).toMatchObject({
      total: 3,
      issues: 2,
      brokenMetadata: 2,
      missingAlt: 0,
      missingCredit: 0,
      missingLicense: 0,
      missingUsages: 0
    })
    expect(audit.issues.map(issue => [issue.code, issue.mediaId, issue.status])).toEqual([
      ['broken-metadata', 'future', 'unsupported'],
      ['broken-metadata', 'corrupt', 'broken']
    ])

    await expect(
      repairStoredMediaMetadata('corrupt', { alt: 'Changed' }, { adapter, now: NOW + 10 })
    ).rejects.toMatchObject({ code: 'invalid' })

    const restoredFile = makeFile(bytes(24, 6), 'restored.png', 'image/png')
    const repaired = await repairStoredMediaMetadata(
      'corrupt',
      { alt: 'Repaired', credit: 'Maker', license: 'CC BY 4.0' },
      { adapter, file: restoredFile, now: NOW + 20 }
    )
    expect(repaired).toMatchObject({
      id: 'corrupt',
      filename: 'restored.png',
      mime: 'image/png',
      size: 24,
      alt: 'Repaired',
      credit: 'Maker',
      usages: [{ note: 'Old usage', addedAt: NOW - 100 }]
    })
    expect(repaired.sha256).toMatch(/^[a-f0-9]{64}$/)
    expect(repaired).not.toHaveProperty('status')
    const afterRepair = await getMedia('corrupt', { adapter })
    expect(afterRepair).toMatchObject({ id: 'corrupt', filename: 'restored.png', alt: 'Repaired' })
    expect(afterRepair.blob).toBeInstanceOf(Blob)

    await expect(
      repairStoredMediaMetadata('future', { alt: 'Downgrade' }, { adapter })
    ).rejects.toMatchObject({ code: 'invalid' })
    expect(await deleteMedia('future', { adapter })).toBe(true)
    expect(await getMedia('future', { adapter })).toBeNull()
  })
})

describe('snippets and attribution', () => {
  const record = {
    filename: 'cover.png',
    mime: 'image/png',
    sourceUrl: 'https://example.com/original/cover.png',
    alt: 'Cover "A" [draft]',
    credit: 'Maker & Co <team>',
    license: 'CC BY 4.0',
    licenseUrl: 'https://creativecommons.org/licenses/by/4.0/'
  }

  it('builds markdown with alt text, credit and license attribution', () => {
    expect(insertMarkdown(record)).toBe(
      '![Cover "A" \\[draft\\]](https://example.com/original/cover.png)\n\n' +
      '*Credit: Maker & Co <team> · License: [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/)*'
    )
    expect(insertMarkdown(record, { url: 'https://cdn.example.com/cover.png' })).toBe(
      '![Cover "A" \\[draft\\]](https://cdn.example.com/cover.png)\n\n' +
      '*Credit: Maker & Co <team> · License: [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/)*'
    )
    expect(insertMarkdown(record, { url: 'javascript:alert(1)' })).toContain('https://example.com/original/cover.png')
    expect(insertMarkdown({ filename: 'plain.png', mime: 'image/png', alt: 'Plain' })).toBe('![Plain](plain.png)')
    expect(insertMarkdown({ filename: 'theme.mp3', mime: 'audio/mpeg', alt: 'Theme music', license: 'CC0 1.0' })).toBe(
      '[Theme music](theme.mp3)\n\n*License: CC0 1.0*'
    )
  })

  it('builds a copy-ready HTML snippet and plain attribution', () => {
    const snippet = copySnippet(record)
    expect(snippet.markdown).toBe(insertMarkdown(record))
    expect(snippet.url).toBe('https://example.com/original/cover.png')
    expect(snippet.attribution).toBe('Credit: Maker & Co <team> · License: CC BY 4.0')
    expect(snippet.text).toBe('Cover "A" [draft]\nCredit: Maker & Co <team> · License: CC BY 4.0')
    expect(snippet.html).toBe(
      '<figure>\n' +
      '  <img src="https://example.com/original/cover.png" alt="Cover &quot;A&quot; [draft]">\n' +
      '  <figcaption>Credit: Maker &amp; Co &lt;team&gt; · License: <a href="https://creativecommons.org/licenses/by/4.0/">CC BY 4.0</a></figcaption>\n' +
      '</figure>'
    )

    const audio = copySnippet({ filename: 'theme.mp3', mime: 'audio/mpeg', alt: 'Theme music' })
    expect(audio.html).toBe('<p><a href="theme.mp3">Theme music</a></p>')
    expect(audio.attribution).toBe('')
  })
})

describe('rights manifest export', () => {
  it('round-trips metadata-only JSON and CSV manifests without blobs', async () => {
    const adapter = createMemoryMediaAdapter()
    const photoFile = makeFile(bytes(128, 1), 'photo-source.png', 'image/png')
    const audioFile = makeFile(bytes(256, 2), 'theme-source.mp3', 'audio/mpeg')

    await addMedia(photoFile, {
      filename: 'photo, "final".png',
      alt: 'A photo "with" comma, quote',
      credit: 'Maker, Inc.',
      license: 'CC BY 4.0',
      licenseUrl: 'https://creativecommons.org/licenses/by/4.0/',
      sourceUrl: 'https://example.com/photo.png',
      notes: 'Line one\nLine two',
      tags: ['cover art', 'Cover Art', 'hero image'],
      usages: [
        { url: 'https://example.com/post-1', note: 'Post, one' },
        { note: 'Newsletter issue' }
      ],
      width: 1200.4,
      height: 800
    }, { adapter, now: NOW })

    await addMedia(audioFile, {
      filename: 'theme.mp3',
      alt: 'Theme music',
      credit: 'Composer',
      license: 'CC0 1.0',
      licenseUrl: 'https://creativecommons.org/publicdomain/zero/1.0/',
      sourceUrl: 'https://example.com/theme.mp3',
      notes: 'No commas here',
      tags: ['audio'],
      usages: [{ url: 'https://example.com/about', note: 'About page' }]
    }, { adapter, now: NOW + 1000 })

    const items = await listMedia(adapter)
    expect(items).toHaveLength(2)

    const jsonText = exportRightsManifest(items, { format: 'json', now: NOW + 5000 })
    expect(jsonText).not.toContain('data:')
    expect(jsonText).not.toContain('base64')
    const parsed = JSON.parse(jsonText)
    expect(parsed).toMatchObject({
      app: 'banksia.io',
      type: 'banksia-media-rights-manifest',
      version: 1,
      exportedAt: new Date(NOW + 5000).toISOString(),
      count: 2
    })
    expect(parsed.records).toHaveLength(2)
    expect(parsed.records).toEqual(items)
    parsed.records.forEach(record => {
      expect(record).not.toHaveProperty('blob')
      expect(record.sha256).toMatch(/^[a-f0-9]{64}$/)
    })

    const csvText = exportRightsManifest(items, { format: 'csv', now: NOW + 5000 })
    expect(csvText).not.toContain('data:')
    expect(csvText).not.toContain('base64')
    expect(csvText).toContain('filename')

    const withExtras = items.map((record, index) => index === 0
      ? {
          ...record,
          blob: new Blob(['secret-original']),
          dataUrl: 'data:image/png;base64,c2VjcmV0'
        }
      : record)
    const extraJson = exportRightsManifest(withExtras, { format: 'json' })
    const extraCsv = exportRightsManifest(withExtras, { format: 'csv' })
    expect(extraJson).not.toContain('secret-original')
    expect(extraJson).not.toContain('c2VjcmV0')
    expect(JSON.parse(extraJson).records[0]).not.toHaveProperty('blob')
    expect(extraCsv).not.toContain('secret-original')
    expect(extraCsv).not.toContain('c2VjcmV0')

    expect(() => exportRightsManifest(items, { format: 'xml' })).toThrow(/JSON or CSV/)
  })

})
