// Server helpers for the public store pages under /c/[token].
import type { Metadata } from 'next'
import { supabaseAdmin } from '@/lib/automations/admin-client'
import { isShareToken } from '@/lib/share'
import { loadStore, type StoreData } from './data'

type Link = { account_id: string; enabled: boolean; title: string | null; whatsapp: string | null; site?: unknown }

async function readLink(token: string): Promise<Link | null> {
  if (!isShareToken(token)) return null
  const db = supabaseAdmin()
  const full = await db.from('catalogue_links').select('account_id, enabled, title, whatsapp, site').eq('token', token).maybeSingle()
  if (full.error) {
    // Before migration 101 there is no site column: show the default store.
    const { data } = await db.from('catalogue_links').select('account_id, enabled, title, whatsapp').eq('token', token).maybeSingle()
    return (data as Link | null) ?? null
  }
  return (full.data as Link | null) ?? null
}

/** The store behind a link that is turned on, or null. */
export async function storeFor(token: string): Promise<StoreData | null> {
  const link = await readLink(token)
  if (!link?.enabled) return null
  return loadStore(supabaseAdmin(), link)
}

export function storeMeta(data: StoreData | null, title?: string, description?: string): Metadata {
  if (!data) return { title: 'Store' }
  return {
    title: { absolute: title ? `${title} | ${data.title}` : data.title },
    description: description?.slice(0, 160),
    robots: { index: false },
  }
}
