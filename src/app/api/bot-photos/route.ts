import { NextResponse } from 'next/server'
import { getCurrentAccount, requireRole, toErrorResponse } from '@/lib/auth/account'
import { supabaseAdmin } from '@/lib/automations/admin-client'
import { PRODUCT_PHOTOS } from '@/lib/sales/product-photos'
import { usesHairCatalog } from '@/lib/account/hair-catalog'

// Photos the WhatsApp bot sends. Each key has a built-in photo; the
// account can replace it with its own picture, caption and page link.
// The keys and built-in photos are ARROW EXIM's hair catalogue, so only
// its workspace has them; other businesses' bots send their own product
// photos from Products.
export async function GET() {
  try {
    const { supabase, accountId } = await getCurrentAccount()
    if (!(await usesHairCatalog(supabaseAdmin(), accountId))) return NextResponse.json({ photos: [], builtin: false })
    const { data, error } = await supabase.from('bot_photos').select('key, image_url, caption, page_url, updated_at')
    if (error) return NextResponse.json({ error: error.message }, { status: 500 })
    const own = new Map((data ?? []).map((r) => [r.key as string, r]))
    const photos = Object.entries(PRODUCT_PHOTOS).map(([key, p]) => {
      const o = own.get(key)
      return {
        key,
        image: o?.image_url ?? p.image,
        caption: o?.caption || p.caption,
        url: o?.page_url || p.url,
        custom: !!o,
        default_image: p.image,
      }
    })
    return NextResponse.json({ photos })
  } catch (err) {
    return toErrorResponse(err)
  }
}

const https = (v: unknown, max = 1000) => (typeof v === 'string' && /^https:\/\/[^\s]+$/.test(v.trim()) ? v.trim().slice(0, max) : null)

export async function PUT(request: Request) {
  let ctx
  try {
    ctx = await requireRole('admin')
  } catch (err) {
    return toErrorResponse(err)
  }
  const b = (await request.json().catch(() => null)) as Record<string, unknown> | null
  const key = typeof b?.key === 'string' ? b.key : ''
  if (!(await usesHairCatalog(supabaseAdmin(), ctx.accountId))) return NextResponse.json({ error: 'Add your product photos in Products.' }, { status: 400 })
  if (!PRODUCT_PHOTOS[key]) return NextResponse.json({ error: 'Unknown product photo.' }, { status: 400 })
  const image = https(b?.image_url)
  if (!image) return NextResponse.json({ error: 'Paste an image link that starts with https://' }, { status: 400 })
  const pageRaw = typeof b?.page_url === 'string' && b.page_url.trim() ? b.page_url : null
  const page = pageRaw ? https(pageRaw) : null
  if (pageRaw && !page) return NextResponse.json({ error: 'The page link must start with https://' }, { status: 400 })
  const caption = typeof b?.caption === 'string' && b.caption.trim() ? b.caption.trim().slice(0, 300) : null
  const { error } = await supabaseAdmin()
    .from('bot_photos')
    .upsert({ account_id: ctx.accountId, key, image_url: image, caption, page_url: page, updated_at: new Date().toISOString() }, { onConflict: 'account_id,key' })
  if (error) return NextResponse.json({ error: error.message }, { status: 500 })
  return NextResponse.json({ ok: true })
}

/** Go back to the built-in photo for a key. */
export async function DELETE(request: Request) {
  let ctx
  try {
    ctx = await requireRole('admin')
  } catch (err) {
    return toErrorResponse(err)
  }
  const key = new URL(request.url).searchParams.get('key') ?? ''
  if (!PRODUCT_PHOTOS[key]) return NextResponse.json({ error: 'Unknown product photo.' }, { status: 400 })
  const { error } = await supabaseAdmin().from('bot_photos').delete().eq('account_id', ctx.accountId).eq('key', key)
  if (error) return NextResponse.json({ error: error.message }, { status: 500 })
  return NextResponse.json({ ok: true })
}
