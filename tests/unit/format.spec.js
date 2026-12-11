import { describe, expect, it } from 'vitest'
import {
  formatCompactNumber,
  formatMoney,
  formatPercent,
  formatPriceUsd,
  formatUsd
} from '../../src/utils/format'

describe('presentation formatters', () => {
  it('formats compact numbers', () => {
    expect(formatCompactNumber(103627812)).toBe('103.6M')
    expect(formatCompactNumber(1234)).toBe('1.2K')
    expect(formatCompactNumber(999)).toBe('999')
    expect(formatCompactNumber(null)).toBe('—')
  })

  it('formats money adaptively for large and sub-unit values', () => {
    expect(formatMoney(1796.56, '€')).toBe('€1,796.56')
    expect(formatMoney(0.42, '£')).toBe('£0.42')
    expect(formatMoney(-1.5, '$')).toBe('$-1.50')
    expect(formatMoney(null, '€')).toBe('—')
    expect(formatPriceUsd(90123.4)).toBe('$90,123')
    expect(formatPriceUsd(1.111)).toBe('$1.11')
    expect(formatPriceUsd(0.3123)).toBe('$0.3123')
    expect(formatPriceUsd(0.000123)).toBe('$0.000123')
  })

  it('formats fixed-decimal USD with optional approximate and zero markers', () => {
    expect(formatUsd(1234.5)).toBe('$1,234.50')
    expect(formatUsd(0.001234, { digits: 4 })).toBe('$0.0012')
    expect(formatUsd(0.001234)).toBe('$0.00')
    expect(formatUsd(null)).toBe('—')
    expect(formatUsd('nope')).toBe('—')
    expect(formatUsd(0, { zeroAsDash: true })).toBe('—')
    expect(formatUsd(2.5, { approximate: true })).toBe('≈ $2.50')
  })

  it('formats percentages with optional sign and precision', () => {
    expect(formatPercent(2.414, { signed: true, digits: 2 })).toBe('+2.41%')
    expect(formatPercent(-2.637, { signed: true, digits: 2 })).toBe('-2.64%')
    expect(formatPercent(0, { signed: true, digits: 2 })).toBe('0.00%')
    expect(formatPercent(98.6)).toBe('98.6%')
    expect(formatPercent(98.6, { digits: 0 })).toBe('99%')
    expect(formatPercent(null)).toBe('—')
    expect(formatPercent(undefined)).toBe('—')
  })
})