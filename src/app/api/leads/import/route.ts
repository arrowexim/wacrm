import { NextResponse } from 'next/server'
import { requireRole, toErrorResponse } from '@/lib/auth/account'
import { supabaseAdmin } from '@/lib/automations/admin-client'
import { isLeadSource, parsePastedLeads, scoreLeadText } from '@/lib/leads'

// Paste a lead list from Alibaba / IndiaMART / TradeIndia / a spreadsheet.
export async function POST(request: Request) {
  let ctx
  try {
    ctx = await requireRole('agent')
  } catch (err) {
    return toErrorResponse(err)
  }
  const b = await request.json().catch(() => null)
  const text = typeof b?.text === 'string' ? b.text.slice(0, 500_000) : ''
  const rows = parsePastedLeads(text)
  if (rows.length === 0) return NextResponse.json({ error: 'No leads found in the pasted text.' }, { status: 400 })
  const source = isLeadSource(b?.source) ? b.source : 'other'
  const { error } = await supabaseAdmin()
    .from('leads')
    .insert(
      rows.map((r) => ({
        account_id: ctx.accountId,
        created_by: ctx.userId,
        ...r,
        source,
        score: scoreLeadText(r.interest),
      })),
    )
  if (error) return NextResponse.json({ error: error.message }, { status: 500 })
  return NextResponse.json({ imported: rows.length }, { status: 201 })
}
