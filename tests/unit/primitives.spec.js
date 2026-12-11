import { describe, expect, it } from 'vitest'
import {
  byteLength,
  isPlainObject,
  normalizeAccountName,
  numberFrom,
  parseTimestampMs,
  roundTo
} from '../../src/utils/primitives'

describe('isPlainObject', () => {
  it('accepts object literals and null-prototype objects', () => {
    expect(isPlainObject({ a: 1 })).toBe(true)
    expect(isPlainObject(Object.create(null))).toBe(true)
  })

  it('rejects null, arrays, class instances and primitives', () => {
    class Thing {}
    expect(isPlainObject(null)).toBe(false)
    expect(isPlainObject([])).toBe(false)
    expect(isPlainObject(new Thing())).toBe(false)
    expect(isPlainObject('x')).toBe(false)
  })
})

describe('normalizeAccountName', () => {
  it('strips the @ prefix, trims and lower-cases', () => {
    expect(normalizeAccountName('  @AusbitBank ')).toBe('ausbitbank')
  })

  it('returns an empty string for missing values', () => {
    expect(normalizeAccountName(null)).toBe('')
  })
})

describe('byteLength', () => {
  it('counts UTF-8 bytes rather than UTF-16 code units', () => {
    expect(byteLength('café')).toBe(5)
  })

  it('serialises non-string values', () => {
    expect(byteLength({ a: 1 })).toBe(7)
  })

  it('returns 0 for values that cannot be serialised', () => {
    const cyclic = {}
    cyclic.self = cyclic
    expect(byteLength(cyclic)).toBe(0)
  })
})

describe('parseTimestampMs', () => {
  it('treats timezone-less Hive timestamps as UTC', () => {
    expect(parseTimestampMs('2026-01-01T00:00:00')).toBe(Date.UTC(2026, 0, 1))
  })

  it('honours explicit timezone offsets', () => {
    expect(parseTimestampMs('2026-01-01T00:00:00Z')).toBe(Date.UTC(2026, 0, 1))
  })

  it('passes finite numbers through and returns 0 for junk', () => {
    expect(parseTimestampMs(1700000000000)).toBe(1700000000000)
    expect(parseTimestampMs('not a date')).toBe(0)
    expect(parseTimestampMs('')).toBe(0)
  })
})

describe('roundTo', () => {
  it('rounds to the requested number of digits', () => {
    expect(roundTo(1.23456789, 3)).toBe(1.235)
    expect(roundTo(1.23456789)).toBe(1.234568)
  })

  it('returns 0 for non-finite input', () => {
    expect(roundTo('nope')).toBe(0)
  })
})

describe('numberFrom', () => {
  it('parses numbers, grouped strings and asset suffixes', () => {
    expect(numberFrom(12.5)).toBe(12.5)
    expect(numberFrom('1,234.5 HIVE')).toBe(1234.5)
    expect(numberFrom(null)).toBe(0)
    expect(numberFrom('nope')).toBe(0)
  })
})
