// A buyer's private page: their orders with payment links and tracking,
// and their invoices. Shows nothing unless the link is on.

import { notFound } from 'next/navigation'
import { supabaseAdmin } from '@/lib/automations/admin-client'
import { isShareToken, portalOrders, type PortalQuoteRow } from '@/lib/share'

export const dynamic = 'force-dynamic'

const STAGE = {
  awaiting_payment: 'Waiting for payment',
  paid: 'Paid, being prepared',
  shipped: 'Shipped',
  delivered: 'Delivered',
  cancelled: 'Cancelled',
} as const

const money = (n: number, cur = 'USD') => `${cur === 'USD' ? '$' : `${cur} `}${Number(n).toLocaleString('en', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`

export default async function BuyerPortalPage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params
  if (!isShareToken(token)) notFound()
  const db = supabaseAdmin()
  const { data: link } = await db.from('buyer_portal_links').select('account_id, contact_id, enabled').eq('token', token).maybeSingle()
  if (!link?.enabled) notFound()
  const [{ data: account }, { data: contact }, { data: quotes }, { data: invoices }, { data: cat }] = await Promise.all([
    db.from('accounts').select('name').eq('id', link.account_id).maybeSingle(),
    db.from('contacts').select('name').eq('id', link.contact_id).eq('account_id', link.account_id).maybeSingle(),
    db
      .from('quotations')
      .select('id, status, items, total_usd, payment_url, carrier, tracking_number, shipped_at, delivered_at, created_at, paid_at')
      .eq('account_id', link.account_id)
      .eq('contact_id', link.contact_id)
      .order('created_at', { ascending: false })
      .limit(100),
    db
      .from('invoices')
      .select('id, number, kind, status, issued_on, currency, total')
      .eq('account_id', link.account_id)
      .eq('contact_id', link.contact_id)
      .neq('status', 'void')
      .order('issued_on', { ascending: false })
      .limit(100),
    db.from('catalogue_links').select('whatsapp').eq('account_id', link.account_id).maybeSingle(),
  ])
  if (!contact) notFound()
  const orders = portalOrders((quotes ?? []) as PortalQuoteRow[])
  const wa = cat?.whatsapp ? `https://wa.me/${cat.whatsapp}` : null

  return (
    <main className="mx-auto max-w-2xl space-y-5 p-4 md:p-8">
      <header className="space-y-1">
        <p className="text-xs text-muted-foreground">{account?.name ?? ''}</p>
        <h1 className="text-2xl font-bold">{contact.name ? `Hi ${contact.name}` : 'Your orders'}</h1>
        <p className="text-sm text-muted-foreground">Your orders, payments, tracking and invoices in one place. Keep this link private.</p>
        {wa && (
          <a href={wa} className="mt-2 inline-flex h-10 items-center rounded-xl bg-[#25D366] px-4 text-sm font-semibold text-white">
            Message us on WhatsApp
          </a>
        )}
      </header>

      <section className="space-y-2">
        <h2 className="text-lg font-semibold">Orders</h2>
        {orders.length === 0 ? (
          <p className="rounded-2xl border bg-card p-4 text-sm text-muted-foreground">No orders yet.</p>
        ) : (
          orders.map((o) => (
            <div key={o.id} className="rounded-2xl border bg-card p-3 text-sm">
              <div className="flex items-center justify-between gap-2">
                <span className="font-semibold">{money(o.total_usd)}</span>
                <span className="rounded-full bg-muted px-2 py-0.5 text-xs font-semibold">{STAGE[o.stage]}</span>
              </div>
              <div className="text-xs text-muted-foreground">{o.date}</div>
              {o.items && <p className="mt-1">{o.items}</p>}
              {o.pay_url && (
                <a href={o.pay_url} target="_blank" rel="noopener noreferrer" className="mt-2 inline-flex h-9 items-center rounded-xl bg-primary px-3 text-xs font-semibold text-primary-foreground">
                  Pay now
                </a>
              )}
              {o.tracking_number && (
                <p className="mt-1 text-xs">
                  {o.carrier ? `${o.carrier}: ` : 'Tracking: '}
                  {o.tracking_url ? (
                    <a href={o.tracking_url} target="_blank" rel="noopener noreferrer" className="text-primary underline">{o.tracking_number}</a>
                  ) : (
                    o.tracking_number
                  )}
                </p>
              )}
            </div>
          ))
        )}
      </section>

      <section className="space-y-2">
        <h2 className="text-lg font-semibold">Invoices</h2>
        {(invoices ?? []).length === 0 ? (
          <p className="rounded-2xl border bg-card p-4 text-sm text-muted-foreground">No invoices yet.</p>
        ) : (
          <ul className="rounded-2xl border bg-card">
            {(invoices ?? []).map((i) => (
              <li key={i.id} className="flex items-center justify-between gap-2 border-b p-3 text-sm last:border-0">
                <div>
                  <div className="font-medium">{i.kind === 'proforma' ? 'Proforma' : 'Invoice'} {i.number}</div>
                  <div className="text-xs text-muted-foreground">{i.issued_on}</div>
                </div>
                <div className="text-right">
                  <div className="font-semibold">{money(Number(i.total), i.currency)}</div>
                  <div className="text-xs text-muted-foreground">{i.status === 'paid' ? 'Paid' : 'Not paid yet'}</div>
                </div>
              </li>
            ))}
          </ul>
        )}
      </section>
    </main>
  )
}
