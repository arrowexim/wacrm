// Instagram and Messenger DMs in the same inbox as WhatsApp (migration 124).
//
// A buyer's DM becomes a conversation with channel 'instagram' or
// 'facebook', keyed by the buyer's page-scoped id. Agents answer it in
// the inbox; the reply goes out through the Page's Send API with the
// Page token saved in Settings → Social pages. Replies made in Meta
// Business Suite arrive as echoes and show in the thread too.

import type { SupabaseClient } from '@supabase/supabase-js'
import { decrypt } from '@/lib/whatsapp/encryption'
import { reopenClosedConversation, wakeSnoozedConversation } from '@/lib/conversations/reopen'

type Db = SupabaseClient
const GRAPH = 'https://graph.facebook.com/v21.0'

export type SocialChannel = 'instagram' | 'facebook'

export const CHANNEL_LABEL: Record<'whatsapp' | SocialChannel, string> = {
  whatsapp: 'WhatsApp',
  instagram: 'Instagram',
  facebook: 'Messenger',
}

export interface DmPage {
  id: string
  account_id: string
  page_id: string
  token_encrypted: string
}

export interface DmAttachment {
  type?: string
  payload?: { url?: string }
}

/** Meta attachment type → our message content type. */
export function attachmentKind(type: string | undefined): 'image' | 'video' | 'audio' | 'document' {
  if (type === 'image' || type === 'video' || type === 'audio') return type
  return 'document'
}

async function buyerName(page: DmPage, channel: SocialChannel, senderId: string): Promise<string> {
  const fallback = channel === 'instagram' ? 'Instagram buyer' : 'Messenger buyer'
  try {
    const url = new URL(`${GRAPH}/${senderId}`)
    url.searchParams.set('fields', channel === 'instagram' ? 'name,username' : 'first_name,last_name')
    url.searchParams.set('access_token', decrypt(page.token_encrypted))
    const res = await fetch(url, { signal: AbortSignal.timeout(10000) })
    const p = (await res.json().catch(() => ({}))) as { name?: string; username?: string; first_name?: string; last_name?: string }
    return (p.name || (p.username ? `@${p.username}` : '') || [p.first_name, p.last_name].filter(Boolean).join(' ') || fallback).slice(0, 120)
  } catch {
    return fallback
  }
}

/** The conversation for this buyer on this channel, created on first contact. */
async function findOrCreateConversation(db: Db, page: DmPage, channel: SocialChannel, buyerId: string) {
  const { data: existing } = await db
    .from('conversations')
    .select('id, status, snoozed_until, contact_id')
    .eq('account_id', page.account_id)
    .eq('channel', channel)
    .eq('channel_user_id', buyerId)
    .maybeSingle()
  if (existing) return existing as { id: string; status: string; snoozed_until: string | null; contact_id: string }

  const { data: account } = await db.from('accounts').select('owner_user_id').eq('id', page.account_id).single()
  const ownerId = (account as { owner_user_id: string } | null)?.owner_user_id
  if (!ownerId) throw new Error('Workspace owner not found')
  const name = await buyerName(page, channel, buyerId)
  const { data: contact, error: cErr } = await db
    .from('contacts')
    .insert({ account_id: page.account_id, user_id: ownerId, name, phone: '' })
    .select('id')
    .single()
  if (cErr || !contact) throw new Error(cErr?.message ?? 'Could not create the contact')
  const { data: convo, error } = await db
    .from('conversations')
    .insert({
      account_id: page.account_id,
      user_id: ownerId,
      contact_id: contact.id,
      channel,
      channel_user_id: buyerId,
      social_page_id: page.id,
      status: 'open',
      unread_count: 0,
    })
    .select('id, status, snoozed_until, contact_id')
    .single()
  if (error || !convo) {
    // Two deliveries raced: use the winner, drop our contact.
    await db.from('contacts').delete().eq('id', contact.id)
    const { data: again } = await db
      .from('conversations')
      .select('id, status, snoozed_until, contact_id')
      .eq('account_id', page.account_id)
      .eq('channel', channel)
      .eq('channel_user_id', buyerId)
      .maybeSingle()
    if (!again) throw new Error(error?.message ?? 'Could not create the conversation')
    return again as { id: string; status: string; snoozed_until: string | null; contact_id: string }
  }
  return convo as { id: string; status: string; snoozed_until: string | null; contact_id: string }
}

/**
 * One DM event into the inbox. `fromBuyer` false is an echo of a reply the
 * Page sent (from Meta Business Suite, or from us: the same mid, so it is
 * stored once). Returns false before migration 124 (no channel column).
 */
export async function routeDmToInbox(
  db: Db,
  page: DmPage,
  channel: SocialChannel,
  event: { buyerId: string; fromBuyer: boolean; mid?: string; text?: string; attachments?: DmAttachment[]; at?: number },
): Promise<boolean> {
  const probe = await db.from('conversations').select('channel').limit(1)
  if (probe.error) return false
  const convo = await findOrCreateConversation(db, page, channel, event.buyerId)
  const att = event.attachments?.find((a) => a.payload?.url)
  const contentType = att ? attachmentKind(att.type) : 'text'
  const text = (event.text ?? '').slice(0, 4096) || null
  const at = event.at ? new Date(event.at).toISOString() : new Date().toISOString()
  const { data: rows, error } = await db
    .from('messages')
    .upsert(
      {
        conversation_id: convo.id,
        sender_type: event.fromBuyer ? 'customer' : 'agent',
        content_type: contentType,
        content_text: text,
        media_url: att?.payload?.url ?? null,
        message_id: event.mid ?? null,
        status: event.fromBuyer ? 'delivered' : 'sent',
        created_at: at,
      },
      { onConflict: 'conversation_id,message_id', ignoreDuplicates: true },
    )
    .select('id')
  if (error) throw new Error(error.message)
  if (!rows || rows.length === 0) return true // replay or our own reply's echo
  const preview = text || `[${contentType}]`
  if (event.fromBuyer) {
    await db.rpc('bump_conversation_on_inbound', { p_conversation_id: convo.id, p_last_message_text: preview })
    await reopenClosedConversation(db, { id: convo.id, status: convo.status })
    await wakeSnoozedConversation(db, { id: convo.id, snoozed_until: convo.snoozed_until })
  } else {
    await db.from('conversations').update({ last_message_text: preview, last_message_at: at, updated_at: new Date().toISOString() }).eq('id', convo.id)
  }
  return true
}

export class SocialSendError extends Error {
  constructor(message: string, public status = 400) {
    super(message)
  }
}

/** Send an agent reply on Instagram or Messenger and store it in the thread. */
export async function sendSocialMessage(
  db: Db,
  accountId: string,
  conversation: { id: string; channel: SocialChannel; channel_user_id: string | null; social_page_id: string | null },
  msg: { type: string; text?: string | null; mediaUrl?: string | null; senderId?: string | null; replyToMessageId?: string | null },
): Promise<{ messageId: string; whatsappMessageId: string }> {
  const label = CHANNEL_LABEL[conversation.channel]
  if (!['text', 'image', 'video', 'audio', 'document'].includes(msg.type)) {
    throw new SocialSendError(`${label} chats take text, photos, videos and files only. Templates, buttons and products are WhatsApp features.`)
  }
  if (!conversation.channel_user_id || !conversation.social_page_id) throw new SocialSendError('This chat is missing its page link.')
  const { data: page } = await db
    .from('social_pages')
    .select('page_id, token_encrypted')
    .eq('id', conversation.social_page_id)
    .eq('account_id', accountId)
    .maybeSingle()
  if (!page) throw new SocialSendError(`The ${label} page for this chat is no longer connected. Reconnect it in Settings → Social pages.`)

  const message =
    msg.type === 'text'
      ? { text: (msg.text ?? '').slice(0, 1000) }
      : { attachment: { type: msg.type === 'document' ? 'file' : msg.type, payload: { url: msg.mediaUrl, is_reusable: false } } }
  if (msg.type === 'text' && !message.text) throw new SocialSendError('Write a message first.')
  if (msg.type !== 'text' && !msg.mediaUrl) throw new SocialSendError('The file is missing.')

  const url = new URL(`${GRAPH}/${page.page_id}/messages`)
  url.searchParams.set('access_token', decrypt(page.token_encrypted as string))
  const res = await fetch(url, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ recipient: { id: conversation.channel_user_id }, messaging_type: 'RESPONSE', message }),
    signal: AbortSignal.timeout(20000),
  })
  const j = (await res.json().catch(() => ({}))) as { message_id?: string; error?: { message?: string; code?: number } }
  if (!res.ok || j.error || !j.message_id) {
    const m = j.error?.message ?? `Meta returned ${res.status}`
    const window = /outside of allowed window|24 hour/i.test(m)
    throw new SocialSendError(window ? `${label} only lets you reply within 24 hours of the buyer's last message.` : `${label} did not send it: ${m}`, 502)
  }

  const now = new Date().toISOString()
  const { data: row, error } = await db
    .from('messages')
    .insert({
      conversation_id: conversation.id,
      sender_type: 'agent',
      sender_id: msg.senderId ?? null,
      content_type: msg.type,
      content_text: msg.type === 'text' ? message.text : msg.text || null,
      media_url: msg.type === 'text' ? null : msg.mediaUrl,
      message_id: j.message_id,
      status: 'sent',
      reply_to_message_id: msg.replyToMessageId || null,
    })
    .select('id')
    .single()
  if (error || !row) throw new SocialSendError(`Sent on ${label} but not saved: ${error?.message ?? 'unknown error'}`, 500)
  await db
    .from('conversations')
    .update({ last_message_text: msg.type === 'text' ? message.text : `[${msg.type}]`, last_message_at: now, updated_at: now })
    .eq('id', conversation.id)
  return { messageId: row.id as string, whatsappMessageId: j.message_id }
}
