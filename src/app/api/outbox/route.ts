import { NextResponse } from 'next/server'
import { getCurrentAccount, toErrorResponse } from '@/lib/auth/account'
import { inWhatsAppWindow } from '@/lib/agents/buyers'

// Buyer messages the agents drafted. Pending ones wait for approval.
export async function GET(request: Request) {
  try {
    const { supabase } = await getCurrentAccount()
    const done = new URL(request.url).searchParams.get('view') === 'done'
    let q = supabase
      .from('buyer_outbox')
      .select('id, contact_id, conversation_id, kind, body, status, reason, error, created_at, decided_at, sent_at, contact:contacts(name, phone), conversation:conversations(last_inbound_at)')
      .order('created_at', { ascending: false })
      .limit(300)
    q = done ? q.in('status', ['sent', 'rejected', 'failed']) : q.in('status', ['pending', 'sending'])
    const { data, error } = await q
    if (error) return NextResponse.json({ error: error.message }, { status: 500 })
    const now = Date.now()
    return NextResponse.json({
      messages: (data ?? []).map((m) => {
        const conv = m.conversation as { last_inbound_at?: string | null } | null
        return { ...m, conversation: undefined, in_window: !!m.conversation_id && inWhatsAppWindow(conv?.last_inbound_at, now) }
      }),
    })
  } catch (err) {
    return toErrorResponse(err)
  }
}
