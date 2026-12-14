// The platform's registrar connection (one for all of OrchidBird), stored in
// platform_registrar with the token encrypted. Server only.
import type { SupabaseClient } from '@supabase/supabase-js'
import { decrypt } from '@/lib/whatsapp/encryption'
import type { NamecomCreds } from './namecom'

export interface RegistrarConfig extends NamecomCreds {
  markupPct: number
  minMargin: number
  enabled: boolean
}

export interface RegistrarRow {
  username: string | null
  token_enc: string | null
  mode: 'test' | 'live'
  markup_pct: number | string
  min_margin_usd: number | string
  enabled: boolean
  updated_at?: string
}

export async function readRegistrarRow(db: SupabaseClient): Promise<{ row: RegistrarRow | null; missing: boolean }> {
  const { data, error } = await db.from('platform_registrar').select('username, token_enc, mode, markup_pct, min_margin_usd, enabled, updated_at').eq('id', 1).maybeSingle()
  if (error) return { row: null, missing: /platform_registrar/.test(error.message) }
  return { row: (data as RegistrarRow | null) ?? null, missing: false }
}

/** The connection when it is set up and turned on, else null. */
export async function loadRegistrar(db: SupabaseClient, opts: { evenIfOff?: boolean } = {}): Promise<RegistrarConfig | null> {
  const { row } = await readRegistrarRow(db)
  if (!row?.username || !row.token_enc) return null
  if (!row.enabled && !opts.evenIfOff) return null
  let token: string
  try {
    token = decrypt(row.token_enc)
  } catch {
    return null
  }
  return { username: row.username, token, mode: row.mode, markupPct: Number(row.markup_pct), minMargin: Number(row.min_margin_usd), enabled: row.enabled }
}
