import { describe, expect, it } from 'vitest'
import { isSimpleAcknowledgement } from './acknowledgement'

describe('isSimpleAcknowledgement', () => {
  it.each(['ok', 'Ok.', 'OKAY!!', 'Thanks', 'thank you 🙏', 'Thank u', 'noted', 'ok thanks', '👍', '🙏🙏', '❤️', 'Great, thanks!'])(
    'treats %j as an acknowledgement',
    (t) => expect(isSimpleAcknowledgement(t)).toBe(true),
  )
  it.each(['', null, 'ok what is the price of 20 inch?', 'Thanks, can you send the catalog?', 'Hi', 'I want 5kg of straight hair', 'ok 20 inch', 'Thank you for the price list, please share video'])(
    'does not treat %j as an acknowledgement',
    (t) => expect(isSimpleAcknowledgement(t)).toBe(false),
  )
})
