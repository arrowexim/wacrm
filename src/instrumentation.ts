// Starts the built-in 30-minute timer for scheduled jobs (Node server
// only; see src/lib/internal-cron.ts).

export async function register() {
  if (process.env.NEXT_RUNTIME === 'nodejs') {
    const { startInternalCron } = await import('./lib/internal-cron')
    startInternalCron()
  }
}
