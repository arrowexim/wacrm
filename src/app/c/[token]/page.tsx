// Public catalogue: bundle prices by length and product photos, from
// one link the business shares. Shows nothing unless the link is on.

import { notFound } from 'next/navigation'
import { supabaseAdmin } from '@/lib/automations/admin-client'
import { isShareToken, mergeBotPhotos, PRICE_PHOTO_KEY, type BotPhotoRow } from '@/lib/share'
import { LENGTHS, PRICE_LIST, SAMPLE_KIT } from '@/lib/sales/pricing'

export const dynamic = 'force-dynamic'

export default async function CataloguePage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params
  if (!isShareToken(token)) notFound()
  const db = supabaseAdmin()
  const { data: link } = await db.from('catalogue_links').select('account_id, enabled, title, note, whatsapp').eq('token', token).maybeSingle()
  if (!link?.enabled) notFound()
  const [{ data: account }, { data: own }] = await Promise.all([
    db.from('accounts').select('name').eq('id', link.account_id).maybeSingle(),
    db.from('bot_photos').select('key, image_url, caption, page_url').eq('account_id', link.account_id),
  ])
  const photos = mergeBotPhotos(own as BotPhotoRow[] | null)
  const title = link.title || account?.name || 'Catalogue'
  const wa = link.whatsapp ? `https://wa.me/${link.whatsapp}?text=${encodeURIComponent('Hi, I saw your catalogue and would like to order.')}` : null
  const rows = Object.entries(PRICE_LIST)
  const shown = new Set(Object.values(PRICE_PHOTO_KEY))
  const more = Object.entries(photos).filter(([k]) => !shown.has(k))

  return (
    <main className="mx-auto max-w-4xl space-y-6 p-4 md:p-8">
      <header className="space-y-1">
        <h1 className="text-2xl font-bold">{title}</h1>
        {link.note && <p className="whitespace-pre-wrap text-sm text-muted-foreground">{link.note}</p>}
        <p className="text-xs text-muted-foreground">Prices in US dollars per 100 g bundle, by length in inches. Shipping is added at checkout.</p>
        {wa && (
          <a href={wa} className="mt-2 inline-flex h-10 items-center rounded-xl bg-[#25D366] px-4 text-sm font-semibold text-white">
            Order on WhatsApp
          </a>
        )}
      </header>

      <section className="overflow-x-auto rounded-2xl border bg-card">
        <table className="w-full min-w-[720px] text-sm">
          <thead>
            <tr className="border-b text-left text-xs text-muted-foreground">
              <th className="p-2">Product</th>
              {LENGTHS.map((l) => (
                <th key={l} className="p-2 text-right">{l}&quot;</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map(([code, p]) => {
              const ph = photos[PRICE_PHOTO_KEY[code]]
              return (
                <tr key={code} className="border-b last:border-0">
                  <td className="p-2">
                    <div className="flex items-center gap-2">
                      {ph && (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img src={ph.image} alt="" className="size-10 flex-none rounded-lg object-cover" loading="lazy" />
                      )}
                      <span className="font-medium">{p.label}</span>
                    </div>
                  </td>
                  {LENGTHS.map((l) => (
                    <td key={l} className="p-2 text-right tabular-nums">{p.prices[l] != null ? `$${p.prices[l]}` : '–'}</td>
                  ))}
                </tr>
              )
            })}
            <tr>
              <td className="p-2 font-medium" colSpan={LENGTHS.length + 1}>
                {SAMPLE_KIT.label}: ${SAMPLE_KIT.price}
              </td>
            </tr>
          </tbody>
        </table>
      </section>

      <section className="space-y-2">
        <h2 className="text-lg font-semibold">More products</h2>
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 md:grid-cols-4">
          {more.map(([k, ph]) => (
            <a key={k} href={ph.url} target="_blank" rel="noopener noreferrer" className="overflow-hidden rounded-2xl border bg-card">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={ph.image} alt={ph.caption} className="aspect-square w-full object-cover" loading="lazy" />
              <div className="p-2 text-xs font-medium">{ph.caption}</div>
            </a>
          ))}
        </div>
        <p className="text-xs text-muted-foreground">Ask us for prices on these.</p>
      </section>
    </main>
  )
}
