import { timingSafeEqual } from 'node:crypto'

/** Shared-secret check for scheduled jobs (x-cron-secret = AUTOMATION_CRON_SECRET). */
export function cronAuthorized(request: Request): 'ok' | 'unconfigured' | 'denied' {
  const expected = process.env.AUTOMATION_CRON_SECRET
  if (!expected) return 'unconfigured'
  const a = Buffer.from(request.headers.get('x-cron-secret') ?? '')
  const b = Buffer.from(expected)
  return a.length === b.length && timingSafeEqual(a, b) ? 'ok' : 'denied'
}
