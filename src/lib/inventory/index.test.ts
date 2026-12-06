import { describe, expect, it } from 'vitest'
import { hairProductKey, hairVariantKey, isMoveReason, parseVariantNames } from './index'

describe('parseVariantNames', () => {
  it('splits commas and lines, trims, drops duplicates and blanks', () => {
    expect(parseVariantNames('S, M ,L\nXL\n\nm')).toEqual(['S', 'M', 'L', 'XL'])
  })
  it('caps at 100 options', () => {
    expect(parseVariantNames(Array.from({ length: 150 }, (_, i) => `o${i}`).join(','))).toHaveLength(100)
  })
})

describe('keys and reasons', () => {
  it('builds hair keys', () => {
    expect(hairProductKey('wavy_1b')).toBe('hair:wavy_1b')
    expect(hairVariantKey('wavy_1b', 22)).toBe('hair:wavy_1b:22')
  })
  it('knows move reasons', () => {
    expect(isMoveReason('purchase')).toBe(true)
    expect(isMoveReason('steal')).toBe(false)
  })
})
