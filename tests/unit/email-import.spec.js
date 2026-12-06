import { describe, expect, it } from 'vitest'
import { emailListCsv, parseEmailList, splitCsvRow } from '../../src/services/emailImport'

describe('email import helpers', () => {
  it('splits quoted cells and escaped quotes', () => {
    expect(splitCsvRow('a,"b,c","d""e"')).toEqual(['a', 'b,c', 'd"e'])
  })

  it('extracts valid emails from headers and mixed columns', () => {
    const result = parseEmailList('name,email\nalice,alice@example.com\nbob,bob@example.com\n')
    expect(result.valid).toEqual(['alice@example.com', 'bob@example.com'])
    expect(result.invalid).toEqual([])
    expect(result.duplicates).toBe(0)
  })

  it('deduplicates case-insensitively and reports invalid rows', () => {
    const result = parseEmailList('Alice@example.com\nalice@example.com\nbob@\nbob@example.com')
    expect(result.valid).toEqual(['Alice@example.com', 'bob@example.com'])
    expect(result.duplicates).toBe(1)
    expect(result.invalid).toEqual(['bob@'])
    expect(result.total).toBe(4)
  })

  it('handles a BOM and mailto prefixes', () => {
    const result = parseEmailList('\uFEFFmailto:alice@example.com\n')
    expect(result.valid).toEqual(['alice@example.com'])
  })

  it('writes a header and one email per row', () => {
    expect(emailListCsv(['a@example.com', 'b@example.com'])).toBe('email\na@example.com\nb@example.com\n')
  })
})
