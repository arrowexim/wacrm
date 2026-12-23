// DNS records of a domain the business bought through OrchidBird. The domain
// lives in OrchidBird's Name.com reseller account, so its records are managed
// here: list, add, change, delete, and ready-made sets.
//   GET ?domain=                                  the records
//   POST { domain, action:'add', record }         add one
//   POST { domain, action:'update', id, record }  change one
//   POST { domain, action:'delete', id }          delete one
//   POST { domain, action:'preset', preset }      add a ready-made set (skips ones already there)

import { NextResponse } from 'next/server'
import { getCurrentAccount, requireRole, toErrorResponse } from '@/lib/auth/account'
import { supabaseAdmin } from '@/lib/automations/admin-client'
import { checkRateLimit, rateLimitResponse, RATE_LIMITS } from '@/lib/rate-limit'
import { checkRecord, isStoreRecord, PRESETS } from '@/lib/domains/dns'
import { createRecord, deleteRecord, listRecords, NamecomError, updateRecord, type ZoneRecord } from '@/lib/domains/namecom'
import { loadRegistrar } from '@/lib/domains/registrar'
import { appHosts } from '@/lib/store/domains'

/** The domain, when this business bought it here and it is registered. */
async function owned(accountId: string, raw: unknown) {
  const domain = String(raw ?? '').trim().toLowerCase()
  if (!/^[a-z0-9.-]{3,253}$/.test(domain)) return null
  const { data } = await supabaseAdmin().from('domain_orders').select('domain, status').eq('account_id', accountId).eq('domain', domain).eq('status', 'registered').limit(1)
  return data?.length ? domain : null
}

const shape = (r: ZoneRecord, target: string) => ({
  id: r.id,
  type: r.type,
  host: r.host ?? '',
  answer: r.answer,
  ttl: r.ttl ?? 300,
  priority: r.priority ?? null,
  store: isStoreRecord({ type: r.type, host: r.host ?? '', answer: r.answer }, target),
})

const fail = (e: unknown) => NextResponse.json({ error: (e instanceof Error ? e.message : '').replace(/Name\.com/g, 'The domain service') || 'The domain service did not answer.' }, { status: e instanceof NamecomError && e.status < 500 ? 400 : 502 })

export async function GET(request: Request) {
  try {
    const { accountId } = await getCurrentAccount()
    const domain = await owned(accountId, new URL(request.url).searchParams.get('domain'))
    if (!domain) return NextResponse.json({ error: 'Only domains bought through OrchidBird can be managed here.' }, { status: 404 })
    const cfg = await loadRegistrar(supabaseAdmin(), { evenIfOff: true })
    if (!cfg) return NextResponse.json({ error: 'Domain records are not available right now. Please try again later.' }, { status: 503 })
    const target = appHosts()[0]
    try {
      const records = await listRecords(cfg, domain)
      return NextResponse.json({ domain, target, records: records.map((r) => shape(r, target)), presets: Object.entries(PRESETS).map(([id, p]) => ({ id, name: p.name, text: p.text })) })
    } catch (e) {
      return fail(e)
    }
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
  const limit = checkRateLimit(`domain-dns:${ctx.userId}`, RATE_LIMITS.adminAction)
  if (!limit.success) return rateLimitResponse(limit)
  const b = (await request.json().catch(() => null)) as Record<string, unknown> | null
  const domain = await owned(ctx.accountId, b?.domain)
  if (!domain) return NextResponse.json({ error: 'Only domains bought through OrchidBird can be managed here.' }, { status: 404 })
  const cfg = await loadRegistrar(supabaseAdmin(), { evenIfOff: true })
  if (!cfg) return NextResponse.json({ error: 'Domain records are not available right now. Please try again later.' }, { status: 503 })
  const id = Number(b?.id)
  try {
    if (b?.action === 'add' || b?.action === 'update') {
      const c = checkRecord(b.record, domain)
      if (!c.ok) return NextResponse.json({ error: c.error }, { status: 400 })
      if (b.action === 'add') await createRecord(cfg, domain, c.record)
      else {
        if (!Number.isInteger(id) || id <= 0) return NextResponse.json({ error: 'Record not found.' }, { status: 400 })
        await updateRecord(cfg, domain, id, c.record)
      }
      return NextResponse.json({ ok: true })
    }
    if (b?.action === 'delete') {
      if (!Number.isInteger(id) || id <= 0) return NextResponse.json({ error: 'Record not found.' }, { status: 400 })
      await deleteRecord(cfg, domain, id)
      return NextResponse.json({ ok: true })
    }
    if (b?.action === 'preset') {
      const p = PRESETS[String(b.preset)]
      if (!p) return NextResponse.json({ error: 'Unknown set of records.' }, { status: 400 })
      const have = await listRecords(cfg, domain)
      const key = (r: { type: string; host?: string; answer: string }) => `${r.type}|${r.host ?? ''}|${r.answer.replace(/\.$/, '').toLowerCase()}`
      const there = new Set(have.map(key))
      let added = 0
      for (const r of p.records(appHosts()[0])) {
        if (there.has(key(r))) continue
        await createRecord(cfg, domain, r)
        added++
      }
      return NextResponse.json({ ok: true, added })
    }
    return NextResponse.json({ error: 'Unknown action.' }, { status: 400 })
  } catch (e) {
    return fail(e)
  }
}
