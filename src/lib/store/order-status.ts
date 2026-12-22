// What a website order's status means, for the server and the screens.

/** Ways to pay where the order is placed first and paid later. */
const PAID_LATER = ['cod', 'manual', 'whatsapp']

/**
 * A checkout the buyer started but didn't finish. An order the shop itself
 * cancelled (it was paid, or was placed to be paid later) is not one, so its
 * buyer never gets a "you left something behind" message.
 */
export function isAbandoned(o: { status: string; provider?: string | null; paid_at?: string | null }): boolean {
  if (o.status === 'pending' || o.status === 'failed') return true
  return o.status === 'cancelled' && !o.paid_at && !PAID_LATER.includes(o.provider ?? '')
}
