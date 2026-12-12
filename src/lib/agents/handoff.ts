// ============================================================
// Handoff desk agent. When the WhatsApp bot hands a chat to a person,
// or promises "our team will confirm…", this makes one high-priority
// task per buyer ("Reply to Tornia: double drawn prices") and alerts
// the owner. When a person then replies in that chat, the task closes
// itself. It never messages buyers.
// ============================================================

import type { supabaseAdmin } from '@/lib/automations/admin-client'
import { alertOwner } from '@/lib/sales/owner-alert'

type Db = ReturnType<typeof supabaseAdmin>

/** A bot reply that leaves something for the team to do. */
const PROMISE =
  /\b(our |the )?team (will|to|can) (confirm|follow up|get back|check|reply|contact|share|send)|passing (this|it|the chat|this chat)( on)? to (a |our |the )?(team|person|colleague)|(sales )?manager will (contact|confirm|reply)|a team member will\b/i

export function promiseIn(text: string | null | undefined): string | null {
  if (!text) return null
  const sentences = text.split(/(?<=[.!?])\s+|\n+/)
  const hit = sentences.find((s) => PROMISE.test(s))
  return hit ? hit.trim().slice(0, 240) : null
}

/** Short reason for the task title. */
export function reasonFrom(summary: string | null, promise: string | null): string {
  const raw = (summary || promise || 'needs a reply').replace(/\s+/g, ' ').trim()
  return raw.length > 90 ? raw.slice(0, 87).trimEnd() + '…' : raw
}

const LOOKBACK_MS = 3 * 86_400_000
export const HANDOFF_SOURCE = 'handoff_agent'

interface Candidate {
  conversationId: string
  contactId: string
  name: string
  since: string
  summary: string | null
  promise: string | null
}

export async function runHandoffDesk(db: Db, now = new Date()): Promise<{ created: number; closed: number }> {
  const since = new Date(now.getTime() - LOOKBACK_MS).toISOString()
  const { data: configs } = await db.from('ai_configs').select('account_id').eq('is_active', true).eq('auto_reply_enabled', true)
  let created = 0
  let closed = 0
  for (const { account_id: accountId } of (configs ?? []) as { account_id: string }[]) {
    try {
      closed += await closeAnswered(db, accountId)
      const found = await candidates(db, accountId, since)
      const added: string[] = []
      for (const c of found) {
        const { data: open } = await db
          .from('tasks')
          .select('id')
          .eq('account_id', accountId)
          .eq('contact_id', c.contactId)
          .in('source', [HANDOFF_SOURCE, 'followup_agent'])
          .ilike('notes', `%/inbox?c=${c.conversationId}%`)
          .is('done_at', null)
          .limit(1)
        if (open?.length) continue
        const { data: lastBuyer } = await db
          .from('messages')
          .select('content_text')
          .eq('conversation_id', c.conversationId)
          .eq('sender_type', 'customer')
          .order('created_at', { ascending: false })
          .limit(1)
        const notes = [
          c.summary ? `Why: ${c.summary}` : null,
          c.promise ? `The bot told the buyer: "${c.promise}"` : null,
          lastBuyer?.[0]?.content_text ? `Buyer's last message: "${String(lastBuyer[0].content_text).slice(0, 400)}"` : null,
          `Open the chat: /inbox?c=${c.conversationId}`,
        ]
          .filter(Boolean)
          .join('\n')
        const row = {
          account_id: accountId,
          title: `Reply to ${c.name}: ${reasonFrom(c.summary, c.promise)}`.slice(0, 300),
          notes,
          due_at: now.toISOString(),
          priority: 'high',
          contact_id: c.contactId,
          source: HANDOFF_SOURCE,
        }
        let { error } = await db.from('tasks').insert(row)
        // Before migration 104 the task list only knows the older sources.
        if (error && /tasks_source_check/.test(error.message)) ({ error } = await db.from('tasks').insert({ ...row, source: 'followup_agent' }))
        if (!error) {
          created++
          added.push(c.name)
        }
      }
      if (added.length) {
        await alertOwner({
          accountId,
          kind: 'buyer',
          title: added.length === 1 ? `${added[0]} needs you` : `${added.length} buyers need you`,
          message: `The bot handed these chats to you: ${added.slice(0, 8).join(', ')}${added.length > 8 ? '…' : ''}. See AI agents → Handoff desk.`,
          priority: 'high',
          click: '/agents',
        }).catch(() => undefined)
      }
    } catch (e) {
      console.warn('[handoff desk] failed', accountId, e)
    }
  }
  return { created, closed }
}

async function candidates(db: Db, accountId: string, since: string): Promise<Candidate[]> {
  const out = new Map<string, Candidate>()
  // 1. Chats the bot handed off.
  const { data: handed } = await db
    .from('conversations')
    .select('id, contact_id, ai_handoff_summary, last_inbound_at, contact:contacts(name, phone)')
    .eq('account_id', accountId)
    .eq('ai_autoreply_disabled', true)
    .not('ai_handoff_summary', 'is', null)
    .gte('last_inbound_at', since)
    .limit(200)
  for (const c of (handed ?? []) as Record<string, unknown>[]) {
    const contact = (Array.isArray(c.contact) ? c.contact[0] : c.contact) as { name?: string; phone?: string } | null
    out.set(c.id as string, {
      conversationId: c.id as string,
      contactId: c.contact_id as string,
      name: contact?.name || contact?.phone || 'buyer',
      since: c.last_inbound_at as string,
      summary: (c.ai_handoff_summary as string) || null,
      promise: null,
    })
  }
  // 2. Bot replies that promised a follow-up.
  const { data: convs } = await db.from('conversations').select('id').eq('account_id', accountId).gte('last_message_at', since).limit(1000)
  const ids = (convs ?? []).map((c) => c.id as string)
  for (let i = 0; i < ids.length; i += 200) {
    const { data: bot } = await db
      .from('messages')
      .select('conversation_id, content_text, created_at')
      .in('conversation_id', ids.slice(i, i + 200))
      .eq('sender_type', 'bot')
      .eq('ai_generated', true)
      .gte('created_at', since)
      .order('created_at', { ascending: false })
      .limit(2000)
    for (const m of (bot ?? []) as { conversation_id: string; content_text: string | null; created_at: string }[]) {
      const promise = promiseIn(m.content_text)
      if (!promise) continue
      const prev = out.get(m.conversation_id)
      if (prev) {
        prev.promise ??= promise
        continue
      }
      out.set(m.conversation_id, { conversationId: m.conversation_id, contactId: '', name: '', since: m.created_at, summary: null, promise })
    }
  }
  // Fill in contacts, and drop chats a person already answered.
  const result: Candidate[] = []
  for (const c of out.values()) {
    if (!c.contactId) {
      const { data: conv } = await db.from('conversations').select('contact_id, contact:contacts(name, phone)').eq('id', c.conversationId).maybeSingle()
      if (!conv?.contact_id) continue
      const contact = (Array.isArray(conv.contact) ? conv.contact[0] : conv.contact) as { name?: string; phone?: string } | null
      c.contactId = conv.contact_id as string
      c.name = contact?.name || contact?.phone || 'buyer'
    }
    const { data: human } = await db
      .from('messages')
      .select('id')
      .eq('conversation_id', c.conversationId)
      .eq('sender_type', 'agent')
      .eq('ai_generated', false)
      .gte('created_at', c.since)
      .limit(1)
    if (human?.length) continue
    result.push(c)
  }
  return result.slice(0, 50)
}

/** Close handoff tasks once a person has replied in that chat. */
async function closeAnswered(db: Db, accountId: string): Promise<number> {
  const { data: open } = await db
    .from('tasks')
    .select('id, notes, created_at')
    .eq('account_id', accountId)
    .in('source', [HANDOFF_SOURCE, 'followup_agent'])
    .like('notes', '%/inbox?c=%')
    .is('done_at', null)
    .limit(200)
  let n = 0
  for (const t of (open ?? []) as { id: string; notes: string | null; created_at: string }[]) {
    const conv = t.notes?.match(/\/inbox\?c=([0-9a-f-]{36})/)?.[1]
    if (!conv) continue
    const { data: reply } = await db
      .from('messages')
      .select('created_at')
      .eq('conversation_id', conv)
      .eq('sender_type', 'agent')
      .eq('ai_generated', false)
      .gte('created_at', t.created_at)
      .order('created_at', { ascending: true })
      .limit(1)
    if (!reply?.length) continue
    const { error } = await db.from('tasks').update({ done_at: reply[0].created_at, updated_at: new Date().toISOString() }).eq('id', t.id)
    if (!error) n++
  }
  return n
}
