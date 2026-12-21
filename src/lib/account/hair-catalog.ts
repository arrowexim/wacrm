// Is this ARROW EXIM's workspace? Only then do ARROW EXIM's built-in hair
// catalogue (price list, photos, sample kit, shipping terms, WhatsApp-bot
// sales rules and PayPal invoicing) apply. Every other business gets only
// its own data. Set by migration 119; users cannot change it.

import type { SupabaseClient } from '@supabase/supabase-js'

const cache = new Map<string, { v: boolean; at: number }>()
const TTL = 60_000

export async function usesHairCatalog(db: SupabaseClient, accountId: string | null | undefined): Promise<boolean> {
  if (!accountId) return false
  const hit = cache.get(accountId)
  if (hit && Date.now() - hit.at < TTL) return hit.v
  const { data, error } = await db.from('accounts').select('hair_catalog').eq('id', accountId).maybeSingle()
  // Before migration 119 there is no column: keep the old behaviour rather
  // than break ARROW EXIM's live bot (the migration ships with this code).
  const v = error ? /hair_catalog/.test(error.message) : Boolean((data as { hair_catalog?: boolean } | null)?.hair_catalog)
  cache.set(accountId, { v, at: Date.now() })
  return v
}
