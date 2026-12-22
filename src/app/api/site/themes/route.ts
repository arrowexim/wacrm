import { NextResponse } from 'next/server'
import { getCurrentAccount, requireRole, toErrorResponse } from '@/lib/auth/account'
import { supabaseAdmin } from '@/lib/automations/admin-client'
import { usesHairCatalog } from '@/lib/account/hair-catalog'
import { newShareToken } from '@/lib/share'
import { THEMES, type ThemeId } from '@/lib/site/config'
import { loadStore } from '@/lib/site/data'
import { fillDemoImages, storePhotos } from '@/lib/site/demo'
import { cleanDoc, type SiteDoc } from '@/lib/site/doc'
import { cleanLibrary, cleanName, freshDraft, MAX_DRAFTS, newDraft, publish, summary, type LibraryTheme } from '@/lib/site/library'

export const dynamic = 'force-dynamic'

// The account's themes: the live one (catalogue_links.site) and the
// library of drafts (catalogue_links.site_library, migration 102).

const NEEDS_MIGRATION = 'Themes need a one-time database update (migration 102). Ask your admin to run it.'
const isColumnError = (m: string) => /site_library|site/.test(m) && /column|does not exist|schema cache/i.test(m)

async function load(accountId: string) {
  const db = supabaseAdmin()
  const [{ data: link, error }, { data: account }, hair] = await Promise.all([
    db.from('catalogue_links').select('token, enabled, title, site, site_library').eq('account_id', accountId).maybeSingle(),
    db.from('accounts').select('name').eq('id', accountId).maybeSingle(),
    usesHairCatalog(db, accountId),
  ])
  if (error) return { error: error.message }
  const title = link?.title || account?.name || undefined
  return {
    link,
    title,
    live: cleanDoc(link?.site, { title, hair }),
    library: cleanLibrary(link?.site_library, title),
  }
}

export async function GET(request: Request) {
  try {
    const { accountId } = await getCurrentAccount()
    const r = await load(accountId)
    if ('error' in r) return NextResponse.json({ error: isColumnError(r.error!) ? NEEDS_MIGRATION : r.error }, { status: isColumnError(r.error!) ? 409 : 500 })
    const id = new URL(request.url).searchParams.get('id')
    if (id) {
      const t = id === 'live' ? { id: 'live', name: r.live.theme.name, doc: r.live } : r.library.find((x) => x.id === id)
      if (!t) return NextResponse.json({ error: 'That theme is no longer in your library.' }, { status: 404 })
      return NextResponse.json({ theme: { id: t.id, name: t.name, doc: t.doc } }, { headers: { 'Cache-Control': 'no-store' } })
    }
    return NextResponse.json({
      live: summary({ name: r.live.theme.name, doc: r.live }),
      library: r.library.map(summary),
      link: r.link ? { token: r.link.token, enabled: r.link.enabled } : null,
      max: MAX_DRAFTS,
    }, { headers: { 'Cache-Control': 'no-store' } })
  } catch (err) {
    return toErrorResponse(err)
  }
}

export async function POST(request: Request) {
  let ctx
  try {
    ctx = await requireRole('admin')
  } catch (err) {
    return toErrorResponse(err)
  }
  const b = (await request.json().catch(() => null)) as Record<string, unknown> | null
  if (!b || typeof b.action !== 'string') return NextResponse.json({ error: 'Missing action.' }, { status: 400 })
  if (JSON.stringify(b).length > 600_000) return NextResponse.json({ error: 'That theme is too large.' }, { status: 413 })
  const r = await load(ctx.accountId)
  if ('error' in r) return NextResponse.json({ error: isColumnError(r.error!) ? NEEDS_MIGRATION : r.error }, { status: isColumnError(r.error!) ? 409 : 500 })

  let live: SiteDoc = r.live
  let library: LibraryTheme[] = r.library
  let result: Record<string, unknown> = {}
  const id = typeof b.id === 'string' ? b.id : ''
  const full = () => library.length >= MAX_DRAFTS

  switch (b.action) {
    case 'create': {
      if (full()) return NextResponse.json({ error: `Your library holds ${MAX_DRAFTS} themes. Delete one first.` }, { status: 400 })
      const preset = (THEMES as readonly string[]).includes(b.preset as string) ? (b.preset as ThemeId) : 'lustre'
      const t = freshDraft(preset, r.title)
      // Start with the store's own photos in the theme's photo spots.
      try {
        const store = await loadStore(supabaseAdmin(), { account_id: ctx.accountId, title: r.title, whatsapp: null })
        t.doc = fillDemoImages(t.doc, storePhotos({ ...store, doc: r.live }))
      } catch {
        /* photos are a nice-to-have */
      }
      library = [t, ...library]
      result = { id: t.id }
      break
    }
    case 'duplicate': {
      if (full()) return NextResponse.json({ error: `Your library holds ${MAX_DRAFTS} themes. Delete one first.` }, { status: 400 })
      const src = id === 'live' ? { name: live.theme.name, doc: live } : library.find((t) => t.id === id)
      if (!src) return NextResponse.json({ error: 'Theme not found.' }, { status: 404 })
      const t = newDraft(src.doc, `Copy of ${src.name}`.slice(0, 60))
      library = [t, ...library]
      result = { id: t.id }
      break
    }
    case 'upload': {
      if (full()) return NextResponse.json({ error: `Your library holds ${MAX_DRAFTS} themes. Delete one first.` }, { status: 400 })
      const doc = cleanDoc(b.doc, { title: r.title })
      const t = newDraft(doc, cleanName(b.name) || doc.theme.name || 'Uploaded theme')
      library = [t, ...library]
      result = { id: t.id }
      break
    }
    case 'save': {
      if (id === 'live') return NextResponse.json({ error: 'Save the live theme from the editor.' }, { status: 400 })
      const i = library.findIndex((t) => t.id === id)
      if (i < 0) return NextResponse.json({ error: 'That theme is no longer in your library.' }, { status: 404 })
      const doc = cleanDoc(b.doc, { title: r.title })
      library = library.map((t, j) => (j === i ? { ...t, doc, name: doc.theme.name || t.name, updated_at: new Date().toISOString() } : t))
      break
    }
    case 'rename': {
      const name = cleanName(b.name)
      if (!name) return NextResponse.json({ error: 'Give the theme a name.' }, { status: 400 })
      if (id === 'live') live = { ...live, theme: { ...live.theme, name } }
      else {
        if (!library.some((t) => t.id === id)) return NextResponse.json({ error: 'Theme not found.' }, { status: 404 })
        library = library.map((t) => (t.id === id ? { ...t, name, doc: { ...t.doc, theme: { ...t.doc.theme, name } } } : t))
      }
      break
    }
    case 'delete':
      if (!library.some((t) => t.id === id)) return NextResponse.json({ error: 'Theme not found.' }, { status: 404 })
      library = library.filter((t) => t.id !== id)
      break
    case 'publish': {
      const p = publish(live, library, id)
      if (!p) return NextResponse.json({ error: 'Theme not found.' }, { status: 404 })
      live = p.live
      library = p.library
      break
    }
    default:
      return NextResponse.json({ error: 'Unknown action.' }, { status: 400 })
  }

  const row = { site: live, site_library: library, updated_at: new Date().toISOString() }
  const db = supabaseAdmin()
  const { error } = r.link
    ? await db.from('catalogue_links').update(row).eq('account_id', ctx.accountId)
    : await db.from('catalogue_links').insert({ account_id: ctx.accountId, token: newShareToken(), ...row })
  if (error) return NextResponse.json({ error: isColumnError(error.message) ? NEEDS_MIGRATION : error.message }, { status: isColumnError(error.message) ? 409 : 500 })
  return NextResponse.json({ ok: true, ...result })
}
