import { describe, expect, it } from 'vitest'
import { formatDateTime, formatScalar, formatUnit } from './format'

describe('formatDateTime', () => {
  it.each([
    ['2026-10-02T09:15:00.123Z', '2026-10-02 09:15'],
    ['2026-10-02T09:15:30+02:00', '2026-10-02 09:15'],
    ['2026-10-02T09:15', '2026-10-02 09:15'],
    // Midnight with nothing after it reads as a date.
    ['2018-04-11T00:00:00', '2018-04-11'],
    ['2018-04-11T00:00:00.000Z', '2018-04-11'],
    ['2018-04-11T00:00', '2018-04-11'],
    ['2018-04-11T00:00:01', '2018-04-11 00:00'],
    // Anything else is left alone.
    ['2018-04-11', '2018-04-11'],
    ['next Tuesday', 'next Tuesday'],
    ['2018-04-11T09:15:00 trailing', '2018-04-11T09:15:00 trailing'],
  ])('%s → %s', (input, output) => {
    expect(formatDateTime(input)).toBe(output)
  })
})

describe('formatScalar', () => {
  it('formats booleans, numbers and date-time strings', () => {
    expect(formatScalar(true)).toBe('Yes')
    expect(formatScalar(false)).toBe('No')
    expect(formatScalar(0)).toBe('0')
    expect(formatScalar(37.8)).toBe('37.8')
    expect(formatScalar('2026-02-20T21:49:00Z')).toBe('2026-02-20 21:49')
  })
})

describe('formatUnit', () => {
  it('maps UCUM codes that read badly, and passes the rest through', () => {
    expect(formatUnit('Cel')).toBe('°C')
    expect(formatUnit('mm[Hg]')).toBe('mmHg')
    expect(formatUnit('/min')).toBe('/min')
  })
})
