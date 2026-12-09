// Built-in timer for the scheduled jobs.
//
// GitHub's scheduler does not reliably run on this repository (it is a
// fork), so the server itself calls its own cron endpoints every 30
// minutes, with the same x-cron-secret check as any outside caller.
// The GitHub workflow stays as a manual / backup trigger.

type Handler = (req: Request) => Promise<Response>
// Route handlers are called in-process (no network hop, no port needed).
const JOBS: [string, () => Promise<{ GET: Handler }>][] = [
  ['/api/sales/cron', () => import('@/app/api/sales/cron/route')],
  ['/api/channels/cron', () => import('@/app/api/channels/cron/route')],
  ['/api/automations/cron', () => import('@/app/api/automations/cron/route') as Promise<{ GET: Handler }>],
  ['/api/flows/cron', () => import('@/app/api/flows/cron/route') as Promise<{ GET: Handler }>],
]
const EVERY_MS = 30 * 60_000

export function startInternalCron() {
  const secret = process.env.AUTOMATION_CRON_SECRET
  if (!secret || process.env.SELLORA_INTERNAL_CRON === 'off') return
  const g = globalThis as { __selloraCron?: boolean }
  if (g.__selloraCron) return
  g.__selloraCron = true

  let running = false
  const run = async () => {
    if (running) return
    running = true
    try {
      for (const [path, load] of JOBS) {
        try {
          const { GET } = await load()
          const res = await GET(new Request(`http://internal${path}`, { headers: { 'x-cron-secret': secret } }))
          console.log(`[cron] ${path} -> ${res.status}`)
        } catch (err) {
          console.warn(`[cron] ${path} failed:`, err instanceof Error ? err.message : err)
        }
      }
    } finally {
      running = false
    }
  }

  // First run shortly after start, then every 30 minutes.
  setTimeout(() => void run(), 2 * 60_000).unref?.()
  setInterval(() => void run(), EVERY_MS).unref?.()

  // Social posts are scheduled to the minute, so they get their own
  // 5-minute timer (scheduled posts go out within 5 minutes of their time).
  let socialBusy = false
  const social = async () => {
    if (socialBusy) return
    socialBusy = true
    try {
      const { GET } = await import('@/app/api/social/cron/route')
      const res = await GET(new Request('http://internal/api/social/cron', { headers: { 'x-cron-secret': secret } }))
      if (res.status !== 200) console.warn(`[cron] /api/social/cron -> ${res.status}`)
    } catch (err) {
      console.warn('[cron] /api/social/cron failed:', err instanceof Error ? err.message : err)
    } finally {
      socialBusy = false
    }
  }
  setInterval(() => void social(), 5 * 60_000).unref?.()
}
