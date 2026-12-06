// ============================================================
// Existing WhatsApp chats -> leads, once per contact.
//
// New buyers become leads on their first message. This catches up the
// chats that started before Leads existed (or while capture was broken),
// so the list doesn't start empty. Only contacts who wrote at least one
// message count, and a contact that already has a lead is left alone.
// ============================================================

import type { supabaseAdmin } from '@/lib/automations/admin-client'
import { countryFromPhone, scoreLeadText } from './index'

type Db = ReturnType<typeof supabaseAdmin>

export interface ChatForLead {
  contactId: string
  name: string | null
  phone: string | null
  /** The buyer's own messages, oldest first. */
  texts: string[]
  lastMessageAt: string | null
}

export interface LeadRow {
  account_id: string
  contact_id: string
  name: string | null
  phone: string | null
  country: string | null
  source: 'whatsapp'
  score: 'hot' | 'warm' | 'cold'
  interest: string | null
  last_activity_at: string
}

/** One lead per chat the buyer wrote in. Pure, for tests. */
export function leadsFromChats(accountId: string, chats: ChatForLead[], now = new Date()): LeadRow[] {
  const out: LeadRow[] = []
  const seen = new Set<string>()
  for (const c of chats) {
    const texts = c.texts.map((t) => t.trim()).filter(Boolean)
    if (!texts.length || seen.has(c.contactId)) continue
    seen.add(c.contactId)
    // Score on everything they wrote; show the first real question.
    const first = texts.find((t) => t.length > 12) ?? texts[0]
    out.push({
      account_id: accountId,
      contact_id: c.contactId,
      name: c.name?.trim() || null,
      phone: c.phone?.trim() || null,
      country: countryFromPhone(c.phone),
      source: 'whatsapp',
      score: scoreLeadText(texts.join('\n')),
      interest: first.slice(0, 500),
      last_activity_at: c.lastMessageAt ?? now.toISOString(),
    })
  }
  return out
}

export interface BackfillResult {
  chats: number
  added: number
  already: number
  no_buyer_message: number
}

const chunk = <T,>(arr: T[], n: number) => {
  const out: T[][] = []
  for (let i = 0; i < arr.length; i += n) out.push(arr.slice(i, i + n))
  return out
}

export async function backfillLeadsFromChats(db: Db, accountId: string): Promise<BackfillResult> {
  // Conversations, newest first (one per contact is enough).
  const convs: { id: string; contact_id: string; last_message_at: string | null }[] = []
  for (let from = 0; from < 20000; from += 1000) {
    const { data, error } = await db
      .from('conversations')
      .select('id, contact_id, last_message_at')
      .eq('account_id', accountId)
      .order('last_message_at', { ascending: false, nullsFirst: false })
      .range(from, from + 999)
    if (error) throw new Error(`Could not read chats: ${error.message}`)
    convs.push(...(data ?? []))
    if (!data || data.length < 1000) break
  }
  const byContact = new Map<string, { ids: string[]; last: string | null }>()
  for (const c of convs) {
    const e = byContact.get(c.contact_id)
    if (e) e.ids.push(c.id)
    else byContact.set(c.contact_id, { ids: [c.id], last: c.last_message_at })
  }
  const result: BackfillResult = { chats: byContact.size, added: 0, already: 0, no_buyer_message: 0 }
  if (!byContact.size) return result

  // Contacts that already have a lead.
  const have = new Set<string>()
  for (const part of chunk([...byContact.keys()], 300)) {
    const { data } = await db.from('leads').select('contact_id').eq('account_id', accountId).in('contact_id', part)
    for (const l of data ?? []) if (l.contact_id) have.add(l.contact_id as string)
  }
  result.already = have.size
  const todo = [...byContact.entries()].filter(([cid]) => !have.has(cid))
  if (!todo.length) return result

  // Contact names and numbers.
  const contacts = new Map<string, { name: string | null; phone: string | null }>()
  for (const part of chunk(todo.map(([cid]) => cid), 300)) {
    const { data } = await db.from('contacts').select('id, name, phone').eq('account_id', accountId).in('id', part)
    for (const c of data ?? []) contacts.set(c.id as string, { name: (c.name as string) ?? null, phone: (c.phone as string) ?? null })
  }

  // The buyer's first few messages in each chat.
  const convToContact = new Map<string, string>()
  for (const [cid, e] of todo) for (const id of e.ids) convToContact.set(id, cid)
  const texts = new Map<string, string[]>()
  for (const part of chunk([...convToContact.keys()], 50)) {
    const { data, error } = await db
      .from('messages')
      .select('conversation_id, content_text, created_at')
      .in('conversation_id', part)
      .eq('sender_type', 'customer')
      .order('created_at', { ascending: true })
      .limit(1000)
    if (error) throw new Error(`Could not read messages: ${error.message}`)
    for (const m of data ?? []) {
      const cid = convToContact.get(m.conversation_id as string)
      if (!cid || !m.content_text) continue
      const list = texts.get(cid) ?? []
      if (list.length < 5) list.push(String(m.content_text))
      texts.set(cid, list)
    }
  }

  const chats: ChatForLead[] = todo.map(([cid, e]) => ({
    contactId: cid,
    name: contacts.get(cid)?.name ?? null,
    phone: contacts.get(cid)?.phone ?? null,
    texts: texts.get(cid) ?? [],
    lastMessageAt: e.last,
  }))
  const rows = leadsFromChats(accountId, chats)
  result.no_buyer_message = todo.length - rows.length

  for (const part of chunk(rows, 500)) {
    const { data, error } = await db
      .from('leads')
      .upsert(part, { onConflict: 'account_id,contact_id', ignoreDuplicates: true })
      .select('id')
    if (error) throw new Error(`Could not save leads: ${error.message}`)
    result.added += data?.length ?? 0
  }
  return result
}
