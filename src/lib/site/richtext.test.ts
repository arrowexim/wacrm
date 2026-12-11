import { describe, expect, it } from 'vitest'
import { parseRich, richToText } from './richtext'

describe('parseRich', () => {
  it('reads bold, italic, links and bullets', () => {
    expect(parseRich('Hi **there** *you*\n\n- one\n- [two](/pages/about)')).toEqual([
      { t: 'p', c: [{ t: 'text', v: 'Hi ' }, { t: 'b', c: [{ t: 'text', v: 'there' }] }, { t: 'text', v: ' ' }, { t: 'i', c: [{ t: 'text', v: 'you' }] }] },
      { t: 'ul', items: [[{ t: 'text', v: 'one' }], [{ t: 'a', href: '/pages/about', c: [{ t: 'text', v: 'two' }] }]] },
    ])
  })
  it('turns unsafe links into plain text', () => {
    expect(parseRich('[x](javascript:alert(1))')[0]).toEqual({ t: 'p', c: [{ t: 'text', v: 'x' }, { t: 'text', v: ')' }] })
  })
  it('keeps HTML as text', () => {
    expect(parseRich('<b>x</b>')).toEqual([{ t: 'p', c: [{ t: 'text', v: '<b>x</b>' }] }])
  })
  it('gives plain words', () => {
    expect(richToText('**A** [b](/x)\n- c')).toBe('A b c')
  })
})
