// Server helpers for the public store pages under /c/[token].
import type { Metadata } from 'next'
import { supabaseAdmin } from '@/lib/automations/admin-client'
import { isShareToken } from '@/lib/share'
import { loadStore, type StoreData } from './data'
import { cleanLibrary } from './library'

type Link = { account_id: string; enabled: boolean; title: string | null; whatsapp: string | null; site?: unknown; site_library?: unknown }

async function readLink(token: string): Promise<Link | null> {
  if (!isShareToken(token)) return null
  const db = supabaseAdmin()
  const lib = await db.from('catalogue_links').select('account_id, enabled, title, whatsapp, site, site_library').eq('token', token).maybeSingle()
  if (!lib.error) return (lib.data as Link | null) ?? null
  const full = await db.from('catalogue_links').select('account_id, enabled, title, whatsapp, site').eq('token', token).maybeSingle()
  if (full.error) {
    // Before migration 101 there is no site column: show the default store.
    const { data } = await db.from('catalogue_links').select('account_id, enabled, title, whatsapp').eq('token', token).maybeSingle()
    return (data as Link | null) ?? null
  }
  return (full.data as Link | null) ?? null
}

const THEME_ID = /^t_[a-z0-9]{1,16}$/

/**
 * The store behind a link that is turned on, or null. With a draft
 * theme id (?theme=t_…), shows that draft instead of the live theme.
 */
export async function storeFor(token: string, theme?: string | null): Promise<StoreData | null> {
  const link = await readLink(token)
  if (!link?.enabled) return null
  let site = link.site
  let previewing: string | null = null
  if (theme && THEME_ID.test(theme)) {
    const draft = cleanLibrary(link.site_library).find((t) => t.id === theme)
    if (draft) {
      site = draft.doc
      previewing = draft.id
    }
  }
  const data = await loadStore(supabaseAdmin(), { ...link, site })
  return { ...data, previewTheme: previewing }
}

export function storeMeta(data: StoreData | null, title?: string, description?: string): Metadata {
  if (!data) return { title: 'Store' }
  return {
    title: { absolute: title ? `${title} | ${data.title}` : data.title },
    description: description?.slice(0, 160),
    robots: { index: false },
    ...(data.doc.theme.favicon ? { icons: { icon: [{ url: data.doc.theme.favicon }] } } : {}),
  }
}
