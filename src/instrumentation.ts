// Built-in timer for the scheduled jobs.
//
// GitHub's scheduler does not reliably run on this repository (it is a
// fork), so the server itself calls its own cron endpoints every 30
// minutes, with the same x-cron-secret check as any outside caller.
// The GitHub workflow stays as a manual / backup trigger.

const JOBS = ['/api/sales/cron', '/api/channels/cron', '/api/automations/cron', '/api/flows/cron']
const EVERY_MS = 30 * 60_000

export function register() {
  if (process.env.NEXT_RUNTIME !== 'nodejs') return
  const secret = process.env.AUTOMATION_CRON_SECRET
  if (!secret || process.env.SELLORA_INTERNAL_CRON === 'off') return
  const g = globalThis as { __selloraCron?: boolean }
  if (g.__selloraCron) return
  g.__selloraCron = true

  let running = false
  const run = async () => {
    if (running) return
    running = true
    const port = process.env.PORT || '3000'
    try {
      for (const path of JOBS) {
        try {
          const res = await fetch(`http://127.0.0.1:${port}${path}`, {
            headers: { 'x-cron-secret': secret },
            signal: AbortSignal.timeout(5 * 60_000),
          })
          if (!res.ok) console.warn(`[cron] ${path} -> ${res.status}`)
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
}
