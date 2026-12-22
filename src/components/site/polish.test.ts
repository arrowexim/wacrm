import { describe, expect, it } from 'vitest'
import { parseCount } from './polish'

describe('count-up numbers', () => {
  it('reads numbers with what sits around them', () => {
    expect(parseCount('100%')).toMatchObject({ pre: '', num: 100, post: '%' })
    expect(parseCount('30+')).toMatchObject({ num: 30, post: '+' })
    expect(parseCount('$1,250')).toMatchObject({ pre: '$', num: 1250, grouped: true })
    expect(parseCount('4.9')).toMatchObject({ num: 4.9, decimals: 1 })
    expect(parseCount('2011')).toMatchObject({ num: 2011 })
  })
  it('leaves words alone', () => {
    expect(parseCount('Free')).toBeNull()
    expect(parseCount('24/7 support')).toBeNull()
    expect(parseCount('0')).toBeNull()
    expect(parseCount('')).toBeNull()
  })
})
