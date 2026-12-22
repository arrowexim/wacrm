import { NextResponse } from 'next/server'
import { randomBytes } from 'node:crypto'
import { getCurrentAccount, requireRole, toErrorResponse } from '@/lib/auth/account'
import { supabaseAdmin } from '@/lib/automations/admin-client'
import { cleanDomain } from '@/lib/store/domains'
import { checkDomain, target, targetIp } from '@/lib/store/domain-check'

// Custom domains for the online store.
//   GET                      list, with the DNS records to add
//   POST { domain }          add one
//   POST { id, action:'verify' }   check its TXT record (and where it points)
//   POST { id, action:'primary' }  make it the domain links use
//   DELETE ?id=              remove

export async function GET() {
  try {
    const { supabase, accountId } = await getCurrentAccount()
    const { data, error } = await supabase.from('store_domains').select('id, domain, verify_token, verified_at, is_primary, last_check_at, last_error, created_at').eq('account_id', accountId).order('created_at')
    if (error) return NextResponse.json({ domains: [], missing: true, target: target() })
    return NextResponse.json({ domains: data ?? [], target: target(), targetIp: await targetIp() })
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
  const db = supabaseAdmin()
  const b = (await request.json().catch(() => null)) as Record<string, unknown> | null

  if (typeof b?.id === 'string') {
    const { data: row } = await db.from('store_domains').select('id, domain, verify_token').eq('id', b.id).eq('account_id', ctx.accountId).maybeSingle()
    if (!row) return NextResponse.json({ error: 'Domain not found' }, { status: 404 })
    if (b.action === 'primary') {
      await db.from('store_domains').update({ is_primary: false }).eq('account_id', ctx.accountId)
      await db.from('store_domains').update({ is_primary: true }).eq('id', row.id)
      return NextResponse.json({ ok: true })
    }
    // verify
    return NextResponse.json(await checkDomain(db, row))
  }

  const domain = cleanDomain(b?.domain)
  if (!domain) return NextResponse.json({ error: 'Type a domain like shop.yourbrand.com' }, { status: 400 })
  const { count } = await db.from('store_domains').select('id', { count: 'exact', head: true }).eq('account_id', ctx.accountId)
  if ((count ?? 0) >= 5) return NextResponse.json({ error: 'You can add up to 5 domains.' }, { status: 400 })
  const { error } = await db.from('store_domains').insert({
    account_id: ctx.accountId,
    domain,
    verify_token: `orchidra-${randomBytes(12).toString('hex')}`,
    is_primary: (count ?? 0) === 0,
  })
  if (error) {
    if (/duplicate|unique/i.test(error.message)) return NextResponse.json({ error: 'That domain is already connected to a store.' }, { status: 409 })
    return NextResponse.json({ error: /store_domains/.test(error.message) ? 'Run migration 106 first.' : 'Could not save.' }, { status: 500 })
  }
  return NextResponse.json({ ok: true })
}

export async function DELETE(request: Request) {
  try {
    const { accountId } = await requireRole('admin')
    const id = new URL(request.url).searchParams.get('id') ?? ''
    await supabaseAdmin().from('store_domains').delete().eq('id', id).eq('account_id', accountId)
    return NextResponse.json({ ok: true })
  } catch (err) {
    return toErrorResponse(err)
  }
}
