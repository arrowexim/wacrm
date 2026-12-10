// ============================================================
// One developer app per network for every business on this server.
//
// When the server has a network's app in its environment (below),
// each business just clicks Connect: no developer account of its own.
// A business that saved its own app (Client ID + secret) in Settings
// keeps using that one instead.
//
//   THREADS_APP_ID / THREADS_APP_SECRET
//   LINKEDIN_CLIENT_ID / LINKEDIN_CLIENT_SECRET
//   PINTEREST_APP_ID / PINTEREST_APP_SECRET
//   GOOGLE_CLIENT_ID / GOOGLE_CLIENT_SECRET
//   TIKTOK_CLIENT_KEY / TIKTOK_CLIENT_SECRET
// ============================================================

import { decrypt } from '@/lib/whatsapp/encryption'

export type AppNetwork = 'threads' | 'linkedin' | 'pinterest' | 'google' | 'tiktok' | 'youtube'

const ENV: Record<AppNetwork, [string, string]> = {
  threads: ['THREADS_APP_ID', 'THREADS_APP_SECRET'],
  linkedin: ['LINKEDIN_CLIENT_ID', 'LINKEDIN_CLIENT_SECRET'],
  pinterest: ['PINTEREST_APP_ID', 'PINTEREST_APP_SECRET'],
  google: ['GOOGLE_CLIENT_ID', 'GOOGLE_CLIENT_SECRET'],
  tiktok: ['TIKTOK_CLIENT_KEY', 'TIKTOK_CLIENT_SECRET'],
  youtube: ['GOOGLE_CLIENT_ID', 'GOOGLE_CLIENT_SECRET'],
}

export interface AppCreds {
  id: string
  secret: string
  shared: boolean
}

/** The server's shared app for a network, if it has one. */
export function sharedApp(n: AppNetwork): AppCreds | null {
  const [idKey, secretKey] = ENV[n]
  const id = process.env[idKey]?.trim()
  const secret = process.env[secretKey]?.trim()
  return id && secret ? { id, secret, shared: true } : null
}

/** The business's own app if saved, else the server's shared app. */
export function appFor(n: AppNetwork, ownId?: string | null, ownSecretEncrypted?: string | null): AppCreds | null {
  if (ownId && ownSecretEncrypted) return { id: ownId, secret: decrypt(ownSecretEncrypted), shared: false }
  return sharedApp(n)
}
