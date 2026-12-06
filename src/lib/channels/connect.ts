// Save a newly connected store and run its first sync, so the owner sees
// products and orders straight away. Shared by the key form and the
// Etsy sign-in.

import { supabaseAdmin } from '@/lib/automations/admin-client'
import { encrypt } from '@/lib/whatsapp/encryption'
import { importCatalog, pullOrders, type ChannelRow } from './sync'
import type { ChannelAdapter, ConnectInfo } from './types'

export async function saveChannelAndSync(
  ctx: { accountId: string; userId: string },
  adapter: ChannelAdapter,
  /** Read at save time and again after the first sync: Etsy renews its token meanwhile. */
  creds: () => Record<string, string>,
  info: ConnectInfo,
  name: string | null,
): Promise<{ result: Record<string, unknown> } | { error: string }> {
  const db = supabaseAdmin()
  const { data: ch, error } = await db
    .from('sales_channels')
    .upsert(
      {
        account_id: ctx.accountId,
        kind: adapter.kind,
        name: (name?.trim() || info.name || `${adapter.label} store`).slice(0, 120),
        external_id: info.externalId,
        credentials_enc: encrypt(JSON.stringify(creds())),
        catalog_version: info.catalogVersion ?? null,
        currency: info.currency ?? null,
        settings: info.settings ?? {},
        status: 'ok',
        last_error: null,
        created_by: ctx.userId,
        updated_at: new Date().toISOString(),
      },
      { onConflict: 'account_id,kind,external_id' },
    )
    .select('*')
    .single()
  if (error || !ch) return { error: error?.message ?? 'Could not save.' }

  const row = ch as ChannelRow
  const before = JSON.stringify(creds())
  const result: Record<string, unknown> = { id: row.id, catalog_version: info.catalogVersion ?? null }
  try {
    result.orders = await pullOrders(db, row, adapter)
  } catch (err) {
    result.orders_error = err instanceof Error ? err.message : 'Order sync failed'
  }
  if (adapter.canImportProducts()) {
    try {
      result.products = await importCatalog(db, row, adapter)
    } catch (err) {
      result.products_error = err instanceof Error ? err.message : 'Product import failed'
    }
  } else {
    result.products_error = info.productsUnsupported ?? 'Product import is not available for this store yet.'
  }
  const after = JSON.stringify(creds())
  if (after !== before) await db.from('sales_channels').update({ credentials_enc: encrypt(after) }).eq('id', row.id)
  return { result }
}
