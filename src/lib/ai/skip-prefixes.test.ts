import { describe, expect, it } from 'vitest'
import { isPhoneSkipped, parseSkipPrefixes } from './skip-prefixes'

describe('parseSkipPrefixes', () => {
  it('returns [] when unset', () => {
    expect(parseSkipPrefixes(undefined)).toEqual([])
    expect(parseSkipPrefixes('')).toEqual([])
  })
  it('splits, strips + and spaces', () => {
    expect(parseSkipPrefixes(' +91, 971 ,')).toEqual(['91', '971'])
  })
})

describe('isPhoneSkipped', () => {
  const p = ['91']
  it('matches Indian numbers in any common format', () => {
    expect(isPhoneSkipped('919884111108', p)).toBe(true)
    expect(isPhoneSkipped('+91 98841 11108', p)).toBe(true)
    expect(isPhoneSkipped('0091 98841 11108', p)).toBe(true)
  })
  it('does not match other countries', () => {
    expect(isPhoneSkipped('+1 555 163 7814', p)).toBe(false)
    expect(isPhoneSkipped('2348012345678', p)).toBe(false)
  })
  it('is a no-op without prefixes or phone', () => {
    expect(isPhoneSkipped('919884111108', [])).toBe(false)
    expect(isPhoneSkipped(null, p)).toBe(false)
  })
})
