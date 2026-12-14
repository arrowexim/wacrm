"use client";

// ============================================================
// Phone alerts inside the OrchidBird Android app.
//
// The app is a Capacitor shell that loads this site, so the native
// PushNotifications plugin is reached through window.Capacitor.Plugins.
// The APK adds "SelloraPush" to its user agent only when it was built
// with Firebase set up; without it, register() would crash the app,
// so we never call it there.
// ============================================================

type Listener = { remove: () => Promise<void> }
interface PushPlugin {
  checkPermissions(): Promise<{ receive: string }>
  requestPermissions(): Promise<{ receive: string }>
  register(): Promise<void>
  createChannel(c: { id: string; name: string; description?: string; importance: number; sound?: string; vibration?: boolean; visibility?: number }): Promise<void>
  addListener(event: 'registration', cb: (t: { value: string }) => void): Promise<Listener>
  addListener(event: 'registrationError', cb: (e: { error: string }) => void): Promise<Listener>
  addListener(event: 'pushNotificationReceived', cb: (n: { title?: string; body?: string; data?: Record<string, string> }) => void): Promise<Listener>
  addListener(event: 'pushNotificationActionPerformed', cb: (a: { notification: { data?: Record<string, string> } }) => void): Promise<Listener>
}

function plugin(): PushPlugin | null {
  if (typeof window === 'undefined') return null
  const cap = (window as unknown as { Capacitor?: { isNativePlatform?: () => boolean; Plugins?: Record<string, unknown> } }).Capacitor
  if (!cap?.isNativePlatform?.()) return null
  return (cap.Plugins?.PushNotifications as PushPlugin | undefined) ?? null
}

/** True inside a OrchidBird app build that can receive phone alerts. */
export function phonePushSupported(): boolean {
  return typeof navigator !== 'undefined' && /SelloraPush/.test(navigator.userAgent) && plugin() !== null
}

/** True inside the OrchidBird app at all (old builds included). */
export function inSelloraApp(): boolean {
  return typeof navigator !== 'undefined' && /SelloraApp/.test(navigator.userAgent)
}

export async function phonePermission(): Promise<'granted' | 'denied' | 'prompt' | 'unsupported'> {
  const p = phonePushSupported() ? plugin() : null
  if (!p) return 'unsupported'
  const r = await p.checkPermissions()
  return r.receive === 'granted' ? 'granted' : r.receive === 'denied' ? 'denied' : 'prompt'
}

let started = false

/**
 * Ask for permission (when `ask`), register with Firebase and save this
 * phone's token. Safe to call on every app start.
 */
export async function startPhonePush(opts: { ask: boolean; onForeground?: (title: string, body: string, link: string) => void }): Promise<'on' | 'denied' | 'unsupported' | 'error'> {
  const p = phonePushSupported() ? plugin() : null
  if (!p) return 'unsupported'
  try {
    let perm = (await p.checkPermissions()).receive
    if (perm !== 'granted' && opts.ask) perm = (await p.requestPermissions()).receive
    if (perm !== 'granted') return perm === 'denied' ? 'denied' : 'unsupported'
    if (!started) {
      started = true
      await p.createChannel({ id: 'sellora_urgent', name: 'Urgent alerts', description: 'Orders, payments and buyers who need you', importance: 5, vibration: true, visibility: 1 })
      await p.createChannel({ id: 'sellora_alerts', name: 'Alerts', description: 'New leads, follow-ups and other updates', importance: 3, visibility: 1 })
      await p.addListener('registration', (t) => {
        void fetch('/api/push/devices', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ token: t.value, platform: 'android', label: deviceLabel() }),
        })
      })
      await p.addListener('registrationError', (e) => console.warn('[push] registration failed', e.error))
      await p.addListener('pushNotificationActionPerformed', (a) => {
        const link = a.notification.data?.link
        if (link) window.location.href = toLocal(link)
      })
      await p.addListener('pushNotificationReceived', (n) => {
        opts.onForeground?.(n.title ?? 'OrchidBird', n.body ?? '', toLocal(n.data?.link ?? ''))
      })
    }
    await p.register()
    return 'on'
  } catch (err) {
    console.warn('[push] start failed', err)
    return 'error'
  }
}

function toLocal(link: string): string {
  if (!link) return ''
  try {
    const u = new URL(link, window.location.origin)
    return u.origin === window.location.origin ? `${u.pathname}${u.search}${u.hash}` : link
  } catch {
    return link
  }
}

function deviceLabel(): string {
  const m = /Android [\d.]+; ([^;)]+)/.exec(navigator.userAgent)
  return m ? m[1].trim().slice(0, 60) : 'Android phone'
}
