import { NextResponse } from 'next/server'
import { requireRole, toErrorResponse } from '@/lib/auth/account'
import { supabaseAdmin } from '@/lib/automations/admin-client'
import { engineSendText } from '@/lib/flows/meta-send'
import { inWhatsAppWindow } from '@/lib/agents/buyers'

// A person approves (sends) or rejects one drafted buyer message.
// This is the only place a buyer-agent message is ever sent.
export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  let ctx
  try {
    ctx = await requireRole('agent')
  } catch (err) {
    return toErrorResponse(err)
  }
  const b = (await request.json().catch(() => null)) as { action?: string; body?: unknown } | null
  const db = supabaseAdmin()
  const now = new Date().toISOString()

  if (b?.action === 'reject') {
    const { data } = await db
      .from('buyer_outbox')
      .update({ status: 'rejected', decided_by: ctx.userId, decided_at: now })
      .eq('id', id)
      .eq('account_id', ctx.accountId)
      .eq('status', 'pending')
      .select('id')
      .maybeSingle()
    if (!data) return NextResponse.json({ error: 'This message is no longer waiting.' }, { status: 409 })
    return NextResponse.json({ ok: true })
  }
  if (b?.action !== 'send') return NextResponse.json({ error: 'Choose send or reject.' }, { status: 400 })

  const edited = typeof b.body === 'string' ? b.body.trim().slice(0, 4000) : null
  // Claim it so two people pressing Send can't send it twice.
  const { data: msg } = await db
    .from('buyer_outbox')
    .update({ status: 'sending', decided_by: ctx.userId, decided_at: now, ...(edited ? { body: edited } : {}) })
    .eq('id', id)
    .eq('account_id', ctx.accountId)
    .eq('status', 'pending')
    .select('id, contact_id, conversation_id, body')
    .maybeSingle()
  if (!msg) return NextResponse.json({ error: 'This message is no longer waiting.' }, { status: 409 })

  const fail = async (error: string) => {
    await db.from('buyer_outbox').update({ status: 'failed', error }).eq('id', id)
    return NextResponse.json({ error }, { status: 400 })
  }
  if (!msg.conversation_id) return fail('This buyer has no WhatsApp chat yet.')
  const { data: conv } = await db.from('conversations').select('last_inbound_at').eq('id', msg.conversation_id).eq('account_id', ctx.accountId).maybeSingle()
  if (!inWhatsAppWindow(conv?.last_inbound_at))
    return fail("WhatsApp only allows a free message within 24 hours of the buyer's last message. Use Broadcasts with an approved template for this buyer.")
  try {
    await engineSendText({ accountId: ctx.accountId, userId: ctx.userId, conversationId: msg.conversation_id, contactId: msg.contact_id, text: msg.body })
  } catch (err) {
    return fail(err instanceof Error ? err.message.slice(0, 300) : 'WhatsApp did not send it.')
  }
  await db.from('buyer_outbox').update({ status: 'sent', sent_at: new Date().toISOString(), error: null }).eq('id', id)
  return NextResponse.json({ ok: true })
}
