import { describe, expect, it } from 'vitest'
import { matchesFuzzy } from './engine'

describe('matchesFuzzy', () => {
  it('matches small typos in longer words', () => {
    expect(matchesFuzzy('what is the pricee?', 'price')).toBe(true)
    expect(matchesFuzzy('prise pls', 'price')).toBe(true)
    expect(matchesFuzzy('Catalouge please', 'catalogue')).toBe(true)
  })
  it('keeps short words exact', () => {
    expect(matchesFuzzy('hii', 'hi')).toBe(false)
    expect(matchesFuzzy('Hi there', 'hi')).toBe(true)
  })
  it('does not match unrelated words', () => {
    expect(matchesFuzzy('thanks a lot', 'price')).toBe(false)
    expect(matchesFuzzy('prize winner', 'invoice')).toBe(false)
  })
  it('matches multi-word keywords in order', () => {
    expect(matchesFuzzy('need a sampel kit', 'sample kit')).toBe(true)
    expect(matchesFuzzy('kit sample', 'sample kit')).toBe(false)
  })
})
