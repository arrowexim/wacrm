import { NextResponse } from 'next/server'
import { randomUUID } from 'node:crypto'
import { requireRole, toErrorResponse } from '@/lib/auth/account'
import { supabaseAdmin } from '@/lib/automations/admin-client'
import { fillOffer } from '@/lib/agents/buyers'

// Marketing agent: one drafted offer per chosen buyer, each waiting for
// approval. Nothing is sent from here.
export async function POST(request: Request) {
  let ctx
  try {
    ctx = await requireRole('agent')
  } catch (err) {
    return toErrorResponse(err)
  }
  const b = (await request.json().catch(() => null)) as { contact_ids?: unknown; text?: unknown; label?: unknown } | null
  const text = typeof b?.text === 'string' ? b.text.trim() : ''
  if (text.length < 5 || text.length > 1500) return NextResponse.json({ error: 'Write the offer (5 to 1500 characters).' }, { status: 400 })
  const ids = Array.isArray(b?.contact_ids) ? [...new Set(b.contact_ids.filter((x): x is string => typeof x === 'string' && /^[0-9a-f-]{36}$/i.test(x)))] : []
  if (!ids.length) return NextResponse.json({ error: 'Choose at least one buyer.' }, { status: 400 })
  if (ids.length > 500) return NextResponse.json({ error: 'At most 500 buyers at a time.' }, { status: 400 })
  const label = typeof b?.label === 'string' ? b.label.trim().slice(0, 80) : 'Offer'

  const db = supabaseAdmin()
  const [{ data: contacts }, { data: convs }] = await Promise.all([
    db.from('contacts').select('id, name').eq('account_id', ctx.accountId).in('id', ids),
    db.from('conversations').select('id, contact_id').eq('account_id', ctx.accountId).in('contact_id', ids),
  ])
  const convOf = new Map((convs ?? []).map((c) => [c.contact_id as string, c.id as string]))
  const batch = randomUUID().slice(0, 8)
  const rows = (contacts ?? [])
    .filter((c) => convOf.has(c.id))
    .map((c) => ({
      account_id: ctx.accountId,
      contact_id: c.id,
      conversation_id: convOf.get(c.id)!,
      kind: 'offer',
      body: fillOffer(text, c.name),
      ref: `offer:${batch}:${c.id}`,
      reason: label,
      created_by: ctx.userId,
    }))
  if (rows.length) {
    const { error } = await db.from('buyer_outbox').insert(rows)
    if (error) return NextResponse.json({ error: error.message }, { status: 500 })
  }
  return NextResponse.json({ drafted: rows.length, skipped_no_chat: (contacts ?? []).length - rows.length })
}
