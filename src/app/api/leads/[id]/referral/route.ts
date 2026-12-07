import { NextResponse } from 'next/server'
import { randomBytes } from 'node:crypto'
import { requireRole, toErrorResponse } from '@/lib/auth/account'
import { supabaseAdmin } from '@/lib/automations/admin-client'

const SITE = () => (process.env.NEXT_PUBLIC_SITE_URL || 'https://crm.arrowexim.com').replace(/\/$/, '')
const ALPHA = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789'
const newCode = () => Array.from(randomBytes(8), (b) => ALPHA[b % ALPHA.length]).join('')

/** This buyer's referral link (made once), and the reward text to share with it. */
export async function POST(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  let ctx
  try {
    ctx = await requireRole('agent')
  } catch (err) {
    return toErrorResponse(err)
  }
  const db = supabaseAdmin()
  const [{ data: lead }, { data: cap }] = await Promise.all([
    db.from('leads').select('id').eq('id', id).eq('account_id', ctx.accountId).maybeSingle(),
    db.from('lead_capture').select('enabled, referral_reward').eq('account_id', ctx.accountId).maybeSingle(),
  ])
  if (!lead) return NextResponse.json({ error: 'Lead not found' }, { status: 404 })
  if (!cap?.enabled) return NextResponse.json({ error: 'Turn on your lead pages first (Leads → Get leads).' }, { status: 400 })
  let { data: row } = await db.from('referral_codes').select('code').eq('account_id', ctx.accountId).eq('lead_id', id).maybeSingle()
  if (!row) {
    const ins = await db.from('referral_codes').insert({ code: newCode(), account_id: ctx.accountId, lead_id: id }).select('code').single()
    if (ins.error) return NextResponse.json({ error: ins.error.message }, { status: 500 })
    row = ins.data
  }
  return NextResponse.json({ url: `${SITE()}/r/${row.code}`, reward: cap.referral_reward ?? null })
}
