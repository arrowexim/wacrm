import { NextResponse } from 'next/server'
import { getCurrentAccount, requireRole, toErrorResponse } from '@/lib/auth/account'
import { supabaseAdmin } from '@/lib/automations/admin-client'
import { checkRateLimit, rateLimitResponse, RATE_LIMITS } from '@/lib/rate-limit'
import { CallError, callAction, callCreds, getCallSettings, requestCallPermission, setCallSettings, startCall } from '@/lib/whatsapp/calling'

// WhatsApp calls.
//   GET                                 calling settings and recent calls
//   PUT  { enabled, icon, callback }    calling settings on the number (admin)
//   POST { action: 'answer', id, sdp }  answer a ringing call with the browser's SDP answer
//   POST { action: 'reject' | 'hangup', id }
//   POST { action: 'call', conversation_id, sdp }    call a buyer who allowed calls
//   POST { action: 'permission', conversation_id }   ask a buyer for permission to call

const bad = (m: string, status = 400) => NextResponse.json({ error: m }, { status })

export async function GET() {
  try {
    const { accountId } = await getCurrentAccount()
    const db = supabaseAdmin()
    const c = await callCreds(db, accountId)
    if (!c) return NextResponse.json({ whatsapp: false })
    const [settings, calls] = await Promise.all([
      getCallSettings(c.token, c.phoneNumberId),
      db.from('whatsapp_calls').select('id, direction, status, from_phone, started_at, duration_seconds, contacts(name, phone)').eq('account_id', accountId).order('started_at', { ascending: false }).limit(50),
    ])
    return NextResponse.json({ whatsapp: true, settings, needs123: !!calls.error && /whatsapp_calls/.test(calls.error.message), calls: calls.data ?? [] })
  } catch (e) {
    return toErrorResponse(e)
  }
}

export async function PUT(request: Request) {
  try {
    const { accountId } = await requireRole('admin')
    const db = supabaseAdmin()
    const c = await callCreds(db, accountId)
    if (!c) return bad('Connect WhatsApp first.')
    const b = (await request.json().catch(() => ({}))) as { enabled?: boolean; icon?: string; callback?: boolean }
    const s = { enabled: b.enabled === true, icon: b.icon === 'DISABLE_ALL' ? ('DISABLE_ALL' as const) : ('DEFAULT' as const), callback: b.callback !== false }
    try {
      await setCallSettings(c.token, c.phoneNumberId, s)
    } catch (e) {
      return bad(e instanceof Error ? e.message : 'Meta did not change the setting.')
    }
    await db.from('whatsapp_config').update({ calling_enabled: s.enabled }).eq('account_id', accountId).then(() => undefined, () => undefined)
    return NextResponse.json({ ok: true })
  } catch (e) {
    return toErrorResponse(e)
  }
}

export async function POST(request: Request) {
  try {
    const { accountId, userId } = await requireRole('agent')
    const limit = checkRateLimit(`calls:${userId}`, RATE_LIMITS.send)
    if (!limit.success) return rateLimitResponse(limit)
    const db = supabaseAdmin()
    const c = await callCreds(db, accountId)
    if (!c) return bad('Connect WhatsApp first.')
    const b = (await request.json().catch(() => ({}))) as { action?: string; id?: string; sdp?: string; conversation_id?: string }
    const sdp = typeof b.sdp === 'string' && b.sdp.length < 20000 ? b.sdp : null
    try {
      if (b.action === 'answer' || b.action === 'reject' || b.action === 'hangup') {
        const { data: call } = await db.from('whatsapp_calls').select('id, call_id, status').eq('id', b.id ?? '').eq('account_id', accountId).maybeSingle()
        if (!call) return bad('Call not found.', 404)
        if (b.action === 'answer') {
          if (call.status !== 'ringing') return bad('This call is no longer ringing.')
          if (!sdp) return bad('No audio from the browser.')
          // Claim the call first so two agents can't both answer it.
          const { data: won } = await db.from('whatsapp_calls').update({ status: 'answered', answered_by: userId, answered_at: new Date().toISOString() }).eq('id', call.id).eq('status', 'ringing').select('id')
          if (!won?.length) return bad('A teammate already answered.')
          try {
            await callAction(c.token, c.phoneNumberId, call.call_id as string, 'pre_accept', sdp)
            await callAction(c.token, c.phoneNumberId, call.call_id as string, 'accept', sdp)
          } catch (e) {
            // Let someone else try: put the call back to ringing.
            await db.from('whatsapp_calls').update({ status: 'ringing', answered_by: null, answered_at: null }).eq('id', call.id)
            throw e
          }
          return NextResponse.json({ ok: true })
        }
        if (b.action === 'reject') {
          await callAction(c.token, c.phoneNumberId, call.call_id as string, 'reject')
          await db.from('whatsapp_calls').update({ status: 'rejected', ended_at: new Date().toISOString(), offer_sdp: null }).eq('id', call.id)
          return NextResponse.json({ ok: true })
        }
        await callAction(c.token, c.phoneNumberId, call.call_id as string, 'terminate')
        return NextResponse.json({ ok: true })
      }
      if (b.action === 'call' || b.action === 'permission') {
        const { data: conv } = await db.from('conversations').select('id, contact_id, contacts(phone)').eq('id', b.conversation_id ?? '').eq('account_id', accountId).maybeSingle()
        const phone = (conv as unknown as { contacts: { phone: string | null } | null } | null)?.contacts?.phone
        if (!conv || !phone) return bad('This chat has no phone number to call.')
        if (b.action === 'permission') {
          await requestCallPermission(c.token, c.phoneNumberId, phone, 'May we call you on WhatsApp about your enquiry?')
          return NextResponse.json({ ok: true })
        }
        if (!sdp) return bad('No audio from the browser.')
        const callId = await startCall(c.token, c.phoneNumberId, phone, sdp)
        const { data: row } = await db.from('whatsapp_calls').insert({ account_id: accountId, call_id: callId, direction: 'outbound', status: 'ringing', contact_id: conv.contact_id, conversation_id: conv.id, from_phone: phone, answered_by: userId }).select('id').single()
        return NextResponse.json({ ok: true, id: row?.id ?? null })
      }
      return bad('Unknown action.')
    } catch (e) {
      if (e instanceof CallError) return bad(e.message, 502)
      throw e
    }
  } catch (e) {
    return toErrorResponse(e)
  }
}
