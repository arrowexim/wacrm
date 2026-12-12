import { describe, expect, it } from 'vitest'
import { promiseIn, reasonFrom } from './handoff'

describe('handoff desk', () => {
  it('finds a bot promise that leaves work for the team', () => {
    expect(promiseIn("Here are the prices. Our team will confirm the double drawn prices shortly. Anything else?")).toBe('Our team will confirm the double drawn prices shortly.')
    expect(promiseIn("Yes, I'm passing this chat to a team member now.")).toContain('passing this chat to a team member')
    expect(promiseIn('Our sales manager will contact you directly with the prices.')).toContain('manager will contact')
    expect(promiseIn('Here is your payment link. We ship within 72 hours.')).toBeNull()
    expect(promiseIn(null)).toBeNull()
  })
  it('makes a short task reason', () => {
    expect(reasonFrom('Wants double drawn prices', null)).toBe('Wants double drawn prices')
    expect(reasonFrom(null, 'x'.repeat(200)).length).toBeLessThanOrEqual(90)
    expect(reasonFrom(null, null)).toBe('needs a reply')
  })
})
