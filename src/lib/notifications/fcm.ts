// ============================================================
// Phone push through Firebase Cloud Messaging (HTTP v1).
//
// FIREBASE_SERVICE_ACCOUNT = the Firebase service-account JSON (or the
// same JSON base64-encoded). Unset = no phone push; alerts still land
// in the bell. No SDK: we sign the Google OAuth JWT with node:crypto.
// ============================================================

import { createSign } from 'node:crypto'

interface ServiceAccount {
  project_id: string
  client_email: string
  private_key: string
}

export function readServiceAccount(raw = process.env.FIREBASE_SERVICE_ACCOUNT): ServiceAccount | null {
  if (!raw || !raw.trim()) return null
  const text = raw.trim().startsWith('{') ? raw.trim() : Buffer.from(raw.trim(), 'base64').toString('utf8')
  try {
    const j = JSON.parse(text) as Partial<ServiceAccount>
    if (!j.project_id || !j.client_email || !j.private_key) return null
    return { project_id: j.project_id, client_email: j.client_email, private_key: j.private_key.replace(/\\n/g, '\n') }
  } catch {
    return null
  }
}

export const pushConfigured = () => readServiceAccount() !== null

const b64url = (b: Buffer | string) => Buffer.from(b).toString('base64').replace(/=+$/, '').replace(/\+/g, '-').replace(/\//g, '_')

let cached: { token: string; exp: number; email: string } | null = null

async function accessToken(sa: ServiceAccount): Promise<string> {
  const now = Math.floor(Date.now() / 1000)
  if (cached && cached.email === sa.client_email && cached.exp - 60 > now) return cached.token
  const header = b64url(JSON.stringify({ alg: 'RS256', typ: 'JWT' }))
  const claims = b64url(
    JSON.stringify({
      iss: sa.client_email,
      scope: 'https://www.googleapis.com/auth/firebase.messaging',
      aud: 'https://oauth2.googleapis.com/token',
      iat: now,
      exp: now + 3600,
    }),
  )
  const signer = createSign('RSA-SHA256')
  signer.update(`${header}.${claims}`)
  const jwt = `${header}.${claims}.${b64url(signer.sign(sa.private_key))}`
  const res = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer', assertion: jwt }),
  })
  const j = (await res.json().catch(() => ({}))) as { access_token?: string; expires_in?: number; error_description?: string }
  if (!res.ok || !j.access_token) throw new Error(`Google sign-in for push failed: ${j.error_description ?? res.status}`)
  cached = { token: j.access_token, exp: now + (j.expires_in ?? 3600), email: sa.client_email }
  return j.access_token
}

export interface PushMessage {
  title: string
  body: string
  link?: string | null
  priority: 'high' | 'default'
  kind: string
  notificationId?: string
}

/** FCM message body for one device. */
export function fcmPayload(token: string, m: PushMessage) {
  return {
    message: {
      token,
      notification: { title: m.title.slice(0, 120), body: m.body.slice(0, 500) },
      data: { link: m.link ?? '', kind: m.kind, id: m.notificationId ?? '' },
      android: {
        priority: m.priority === 'high' ? 'HIGH' : 'NORMAL',
        notification: {
          channel_id: m.priority === 'high' ? 'sellora_urgent' : 'sellora_alerts',
          sound: 'default',
          tag: m.notificationId,
        },
      },
    },
  }
}

/** Send to each token. Returns tokens the phone no longer has (to delete). */
export async function sendPush(tokens: string[], m: PushMessage): Promise<{ sent: number; dead: string[]; error?: string }> {
  const sa = readServiceAccount()
  if (!sa || !tokens.length) return { sent: 0, dead: [] }
  let token: string
  try {
    token = await accessToken(sa)
  } catch (err) {
    return { sent: 0, dead: [], error: err instanceof Error ? err.message : String(err) }
  }
  let sent = 0
  const dead: string[] = []
  let error: string | undefined
  await Promise.all(
    tokens.map(async (t) => {
      try {
        const res = await fetch(`https://fcm.googleapis.com/v1/projects/${sa.project_id}/messages:send`, {
          method: 'POST',
          headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
          body: JSON.stringify(fcmPayload(t, m)),
        })
        if (res.ok) {
          sent++
          return
        }
        const text = await res.text()
        if (res.status === 404 || /UNREGISTERED|registration-token-not-registered/.test(text)) dead.push(t)
        else if (res.status === 400 && /INVALID_ARGUMENT/.test(text) && /token/i.test(text)) dead.push(t)
        else error = `FCM ${res.status}: ${text.slice(0, 200)}`
      } catch (err) {
        error = err instanceof Error ? err.message : String(err)
      }
    }),
  )
  return { sent, dead, error }
}
