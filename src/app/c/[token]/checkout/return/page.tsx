// Where PayPal sends the buyer back: capture the payment and say what happened.
import type { Metadata } from 'next'
import { notFound } from 'next/navigation'
import { supabaseAdmin } from '@/lib/automations/admin-client'
import { checkoutLink, storeBase } from '@/lib/site/public'
import { findOrder, loadPayments, settleOrder } from '@/lib/store/orders'

export const dynamic = 'force-dynamic'
export const metadata: Metadata = { title: 'Your order', robots: { index: false } }

type P = { params: Promise<{ token: string }>; searchParams: Promise<{ o?: string | string[]; cancel?: string | string[] }> }

export default async function CheckoutReturn({ params, searchParams }: P) {
  const { token } = await params
  const sp = await searchParams
  const link = await checkoutLink(token)
  if (!link) notFound()
  const db = supabaseAdmin()
  const order = await findOrder(db, link.accountId, typeof sp.o === 'string' ? sp.o : '')
  if (!order) notFound()
  const { creds } = await loadPayments(db, link.accountId)
  let status = order.status
  let problem = false
  if (creds && status === 'pending') {
    try {
      status = await settleOrder(db, order, creds, { capture: sp.cancel !== '1' })
      if (status === 'pending' && sp.cancel === '1') {
        await db.from('store_orders').update({ status: 'cancelled', updated_at: new Date().toISOString() }).eq('id', order.id).eq('status', 'pending')
        status = 'cancelled'
      }
    } catch (e) {
      console.error('[checkout return] settle failed', e)
      problem = true
    }
  }
  const home = (await storeBase(token)) || '/'
  const paid = status === 'paid'
  const title = paid ? 'Thank you, your order is paid' : status === 'cancelled' ? 'Payment cancelled' : status === 'failed' ? 'We need to check this payment' : 'Payment not finished yet'
  const body = paid
    ? `Order ${order.number} for $${Number(order.total).toFixed(2)} is confirmed. PayPal has emailed your receipt${order.buyer_email ? ` to ${order.buyer_email}` : ''}. We will email you when it ships.`
    : status === 'cancelled'
      ? `No money was taken for order ${order.number}. Your basket is still on the store if you want to try again.`
      : status === 'failed'
        ? `Something did not match on order ${order.number}. ${link.title} will check it and contact you. Please don't pay again.`
        : problem
          ? `We could not reach PayPal just now. If you approved the payment, order ${order.number} will be confirmed within the hour. Please don't pay again.`
          : `PayPal has not confirmed order ${order.number} yet. If you approved it, it will be confirmed shortly.`
  return (
    <main style={{ minHeight: '100vh', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 24, background: '#fbf8f3', color: '#1b1722', fontFamily: 'system-ui, sans-serif' }}>
      <div style={{ maxWidth: 520, width: '100%', background: '#fff', borderRadius: 20, padding: 32, boxShadow: '0 12px 40px rgba(27,23,34,.1)', display: 'flex', flexDirection: 'column', gap: 16 }}>
        <div style={{ fontSize: 14, color: '#6b6474' }}>{link.title}</div>
        <h1 style={{ margin: 0, fontSize: 28, lineHeight: 1.2 }}>{title}</h1>
        <p style={{ margin: 0, fontSize: 16, lineHeight: 1.5, color: '#4a4452' }}>{body}</p>
        <a href={home} style={{ alignSelf: 'flex-start', minHeight: 44, padding: '0 18px', display: 'inline-flex', alignItems: 'center', borderRadius: 12, background: '#1b1722', color: '#fff', textDecoration: 'none', fontWeight: 600 }}>
          Back to the store
        </a>
      </div>
    </main>
  )
}
