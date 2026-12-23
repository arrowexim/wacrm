// Finish a paid (or owner) domain order: register at Name.com, point it at
// OrchidBird and connect it to the business's store.
import { randomBytes } from 'node:crypto'
import type { SupabaseClient } from '@supabase/supabase-js'
import { appHosts } from '@/lib/store/domains'
import { createRecord, registerDomain, type Contact } from './namecom'
import type { RegistrarConfig } from './registrar'
import { ensureOnHosting, hostingConfig } from '@/lib/hosting/hostinger'

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export async function completeDomainOrder(db: SupabaseClient, cfg: RegistrarConfig, o: any, opts: { connectStore?: boolean } = {}): Promise<{ ok: boolean; error?: string }> {
  try {
    const reg = await registerDomain(cfg, {
      domain: o.domain,
      years: o.years,
      contact: o.contact as Contact,
      // a premium name needs the total for the same number of years
      premiumPrice: o.premium ? Number(o.cost_usd) : undefined,
      idempotencyKey: `orchidra-${o.id}`,
    })
    await db.from('domain_orders').update({
      status: 'registered',
      provider_order_id: reg.order ? String(reg.order) : null,
      expires_at: reg.expireDate,
      error: null,
      updated_at: new Date().toISOString(),
    }).eq('id', o.id)
  } catch (e) {
    await db.from('domain_orders').update({ status: 'failed', error: (e instanceof Error ? e.message : 'Registration failed').slice(0, 500), updated_at: new Date().toISOString() }).eq('id', o.id)
    return { ok: false, error: e instanceof Error ? e.message : 'Registration failed' }
  }

  // Point the new domain at OrchidBird and connect it to the store.
  const target = appHosts()[0]
  const notes: string[] = []
  for (const r of [
    { type: 'ANAME' as const, host: '@', answer: target },
    { type: 'CNAME' as const, host: 'www', answer: target },
  ]) {
    await createRecord(cfg, o.domain, r).catch((e) => notes.push(e instanceof Error ? e.message : 'DNS record failed'))
  }
  if (opts.connectStore === false) {
    if (notes.length) await db.from('domain_orders').update({ error: `Registered. DNS: ${notes.join('; ')}`.slice(0, 500) }).eq('id', o.id)
    return { ok: true }
  }
  const { data: hasMain } = await db.from('store_domains').select('id').eq('account_id', o.account_id).eq('is_primary', true).limit(1)
  for (const [i, d] of [o.domain, `www.${o.domain}`].entries()) {
    // The ownership record is added here too, so the hourly check can confirm
    // the name once DNS has spread and its HTTPS certificate is on.
    const token = `orchidra-${randomBytes(12).toString('hex')}`
    await createRecord(cfg, o.domain, { type: 'TXT', host: i === 0 ? '_orchidra' : '_orchidra.www', answer: token }).catch((e) => notes.push(e instanceof Error ? e.message : 'TXT record failed'))
    await db.from('store_domains').upsert(
      { account_id: o.account_id, domain: d, verify_token: token, verified_at: null, is_primary: i === 0 && !(hasMain ?? []).length, last_check_at: null, last_error: 'Setting up: DNS and the secure certificate (HTTPS) are on their way. This usually takes under an hour.' },
      { onConflict: 'domain', ignoreDuplicates: true },
    )
  }
  // Put both names on OrchidBird's hosting and start their certificates.
  const hc = hostingConfig()
  if (hc) {
    for (const d of [o.domain, `www.${o.domain}`]) {
      const h = await ensureOnHosting(hc, d)
      if (!h.ok) notes.push(`HTTPS for ${d}: ${h.error}`)
    }
  }
  if (notes.length) await db.from('domain_orders').update({ error: `Registered. DNS: ${notes.join('; ')}`.slice(0, 500) }).eq('id', o.id)
  return { ok: true }
}
