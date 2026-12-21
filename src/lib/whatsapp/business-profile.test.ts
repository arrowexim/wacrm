import { describe, expect, it } from 'vitest'
import { chatLink, cleanProfile } from './business-profile'

describe('business profile', () => {
  it('keeps good values and reports problems in plain words', () => {
    const ok = cleanProfile({ about: ' Factory direct ', websites: ['https://shop.example.com', '', 'https://x.example.com', 'https://third.example.com'], vertical: 'RETAIL', email: 'hi@shop.example.com' })
    expect(ok.problems).toEqual([])
    expect(ok.profile).toMatchObject({ about: 'Factory direct', websites: ['https://shop.example.com', 'https://x.example.com'], vertical: 'RETAIL' })
    const badOnes = cleanProfile({ about: '', websites: ['shop.com'], vertical: 'NOPE', email: 'nope', description: 'x'.repeat(600) })
    expect(badOnes.problems.join(' ')).toMatch(/About cannot be empty/)
    expect(badOnes.problems.join(' ')).toMatch(/start with https/)
    expect(badOnes.problems.join(' ')).toMatch(/category/)
    expect(badOnes.problems.join(' ')).toMatch(/email/)
    expect(badOnes.problems.join(' ')).toMatch(/512/)
  })
  it('makes a wa.me link with the first message', () => {
    expect(chatLink('+91 98841 11108', 'Hi there!')).toBe('https://wa.me/919884111108?text=Hi%20there!')
    expect(chatLink('+1 (555) 010-0000')).toBe('https://wa.me/15550100000')
  })
})
