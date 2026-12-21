// WhatsApp Business Calling (Cloud API). Buyers call the business number
// from WhatsApp; the inbox rings, an agent answers in the browser (WebRTC),
// and every call is logged in the chat. Agents can also call a buyer who
// has given call permission.
//
// Meta sends the buyer's audio offer (SDP) in a "calls" webhook; the
// browser makes the answer and the server passes it to Meta with
// pre_accept, then accept. Hanging up is "terminate"; turning a call down
// is "reject".

import type { SupabaseClient } from '@supabase/supabase-js'
import { decrypt } from './encryption'
import { META_API_BASE } from './meta-api'

export class CallError extends Error {}

export interface CallSettings { enabled: boolean; icon: 'DEFAULT' | 'DISABLE_ALL'; callback: boolean }

async function graph<T>(token: string, path: string, body?: unknown): Promise<T> {
  const r = await fetch(`${META_API_BASE}/${path}`, {
    method: body ? 'POST' : 'GET',
    headers: { Authorization: `Bearer ${token}`, ...(body ? { 'Content-Type': 'application/json' } : {}) },
    body: body ? JSON.stringify(body) : undefined,
    cache: 'no-store',
  })
  const j = (await r.json().catch(() => ({}))) as T & { error?: { message?: string; error_user_msg?: string; code?: number } }
  if (!r.ok || j.error) {
    const m = j.error?.error_user_msg || j.error?.message || `error ${r.status}`
    throw new CallError(/not.*(enabled|eligible|available)|permission/i.test(m) ? `Meta says: ${m} WhatsApp calling may not be available for this number yet.` : `Meta says: ${m}`)
  }
  return j
}

export async function getCallSettings(token: string, phoneNumberId: string): Promise<CallSettings | null> {
  try {
    const j = await graph<{ calling?: { status?: string; call_icon_visibility?: string; callback_permission_status?: string } }>(token, `${phoneNumberId}/settings`)
    const c = j.calling
    if (!c) return null
    return { enabled: c.status === 'ENABLED', icon: c.call_icon_visibility === 'DISABLE_ALL' ? 'DISABLE_ALL' : 'DEFAULT', callback: c.callback_permission_status === 'ENABLED' }
  } catch {
    return null
  }
}

export async function setCallSettings(token: string, phoneNumberId: string, s: CallSettings): Promise<void> {
  await graph(token, `${phoneNumberId}/settings`, {
    calling: { status: s.enabled ? 'ENABLED' : 'DISABLED', call_icon_visibility: s.icon, callback_permission_status: s.callback ? 'ENABLED' : 'DISABLED' },
  })
}

export type CallAction = 'pre_accept' | 'accept' | 'reject' | 'terminate'

/** Answer, turn down or hang up a call. pre_accept and accept carry the browser's SDP answer. */
export async function callAction(token: string, phoneNumberId: string, callId: string, action: CallAction, sdp?: string): Promise<void> {
  await graph(token, `${phoneNumberId}/calls`, {
    messaging_product: 'whatsapp',
    call_id: callId,
    action,
    ...(sdp && (action === 'pre_accept' || action === 'accept') ? { session: { sdp_type: 'answer', sdp } } : {}),
  })
}

/** Start a call to a buyer who allowed calls. Returns Meta's call id; the answer comes by webhook. */
export async function startCall(token: string, phoneNumberId: string, to: string, offerSdp: string): Promise<string> {
  const j = await graph<{ calls?: { id?: string }[] }>(token, `${phoneNumberId}/calls`, {
    messaging_product: 'whatsapp',
    to: to.replace(/[^\d]/g, ''),
    action: 'connect',
    session: { sdp_type: 'offer', sdp: offerSdp },
  })
  const id = j.calls?.[0]?.id
  if (!id) throw new CallError('Meta did not start the call.')
  return id
}

/** Ask a buyer for permission to call them (an interactive call-permission request). */
export async function requestCallPermission(token: string, phoneNumberId: string, to: string, body: string): Promise<void> {
  await graph(token, `${phoneNumberId}/messages`, {
    messaging_product: 'whatsapp',
    recipient_type: 'individual',
    to: to.replace(/[^\d]/g, ''),
    type: 'interactive',
    interactive: { type: 'call_permission_request', action: { name: 'call_permission_request' }, body: { text: body.slice(0, 1024) } },
  })
}

export async function callCreds(db: SupabaseClient, accountId: string): Promise<{ token: string; phoneNumberId: string } | null> {
  const { data } = await db.from('whatsapp_config').select('phone_number_id, access_token').eq('account_id', accountId).maybeSingle()
  if (!data?.phone_number_id || !data.access_token) return null
  try {
    return { phoneNumberId: data.phone_number_id as string, token: decrypt(data.access_token as string) }
  } catch {
    return null
  }
}

/* ------------------------------------------------------------- webhook */

export interface CallEvent {
  id: string
  from?: string
  to?: string
  event?: string
  status?: string | string[]
  timestamp?: string
  direction?: string
  duration?: number | string
  start_time?: string
  end_time?: string
  session?: { sdp_type?: string; sdp?: string }
}

const iso = (ts?: string) => (ts && /^\d+$/.test(ts) ? new Date(Number(ts) * 1000).toISOString() : new Date().toISOString())

/** How a call event changes the call log row. Pure, for tests. */
export function callUpdate(e: CallEvent, inbound: boolean): Record<string, unknown> {
  const ev = (e.event ?? '').toLowerCase()
  const status = (Array.isArray(e.status) ? e.status[0] : e.status ?? '').toUpperCase()
  if (ev === 'connect') {
    // Inbound: the buyer's offer. Outbound: the buyer's answer.
    if (inbound) return { status: 'ringing', offer_sdp: e.session?.sdp?.slice(0, 20000) ?? null, started_at: iso(e.timestamp) }
    return { answer_sdp: e.session?.sdp?.slice(0, 20000) ?? null, status: 'answered', answered_at: iso(e.timestamp) }
  }
  if (ev === 'terminate') {
    const dur = Number(e.duration)
    const answered = Number.isFinite(dur) && dur > 0
    return {
      status: answered || status === 'COMPLETED' ? (answered ? 'completed' : 'missed') : status === 'REJECTED' ? 'rejected' : status === 'FAILED' ? 'failed' : 'missed',
      ended_at: iso(e.end_time ?? e.timestamp),
      ...(answered ? { duration_seconds: Math.round(dur) } : {}),
      offer_sdp: null,
      answer_sdp: null,
    }
  }
  return {}
}

export function callLogText(status: string, inbound: boolean, seconds?: number | null): string {
  const who = inbound ? 'Call from buyer' : 'Call to buyer'
  if (status === 'completed') return `📞 ${who} · ${Math.floor((seconds ?? 0) / 60)}:${String((seconds ?? 0) % 60).padStart(2, '0')}`
  if (status === 'missed') return `📞 Missed ${inbound ? 'call from buyer' : 'call'}`
  if (status === 'rejected') return `📞 ${who} · declined`
  if (status === 'failed') return `📞 ${who} · failed`
  return `📞 ${who}`
}
