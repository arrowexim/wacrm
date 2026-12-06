import { describe, expect, it } from 'vitest'
import { parseReplyActions } from './reply-actions'

describe('parseReplyActions', () => {
  it('returns plain text untouched', () => {
    expect(parseReplyActions('Hi! 18" wavy is $85.')).toEqual({ text: 'Hi! 18" wavy is $85.', photos: [], order: null, orderInvalid: false })
  })

  it('extracts photos (max 2, known keys only) and strips tags', () => {
    const r = parseReplyActions('Here you go [[PHOTO wavy]] [[PHOTO curly]] [[PHOTO straight]] [[PHOTO unicorn]]')
    expect(r.photos).toEqual(['wavy', 'curly'])
    expect(r.text).toBe('Here you go')
  })

  it('extracts an order', () => {
    const r = parseReplyActions('Great, sending your link now.\n[[ORDER {"items":[{"product":"wavy_1b","length":18,"qty":3}],"shipping":"express"}]]')
    expect(r.order).toEqual({ items: [{ product: 'wavy_1b', length: 18, qty: 3 }], shipping: 'express' })
    expect(r.text).toBe('Great, sending your link now.')
  })

  it('flags a broken order tag and never leaks it', () => {
    const r = parseReplyActions('Ok [[ORDER {items: oops}]]')
    expect(r.order).toBeNull()
    expect(r.orderInvalid).toBe(true)
    expect(r.text).toBe('Ok')
  })

  it('removes any stray tag', () => {
    expect(parseReplyActions('Hello [[SOMETHING]]').text).toBe('Hello')
  })
})
