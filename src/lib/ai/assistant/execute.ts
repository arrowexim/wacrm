// ============================================================
// Ask AI: run an action the user confirmed.
// ============================================================

import type { SupabaseClient } from '@supabase/supabase-js'
import { logActivity } from '@/lib/leads/workflow'
import { countryFromPhone } from '@/lib/leads'
import { cleanEmail, cleanPhone } from '@/lib/leads/capture'
import { sendMessageToConversation } from '@/lib/whatsapp/send-message'
import { ACTION_NAMES } from './tools'

type Db = SupabaseClient
const isUuid = (v: unknown): v is string => typeof v === 'string' && /^[0-9a-f-]{36}$/i.test(v)
const text = (v: unknown, max: number) => (typeof v === 'string' && v.trim() ? v.trim().slice(0, max) : null)
const iso = (v: unknown) => {
  if (typeof v !== 'string') return null
  const d = new Date(v)
  return Number.isNaN(d.getTime()) ? null : d.toISOString()
}

export async function executeAction(
  db: Db,
  ctx: { accountId: string; userId: string },
  tool: string,
  input: Record<string, unknown>,
): Promise<{ ok: true; message: string; link?: string }> {
  if (!ACTION_NAMES.has(tool)) throw new Error('Unknown action')
  switch (tool) {
    case 'update_lead': {
      if (!isUuid(input.lead_id)) throw new Error('Unknown lead')
      const { data: lead } = await db.from('leads').select('id, name, status').eq('account_id', ctx.accountId).eq('id', input.lead_id).maybeSingle()
      if (!lead) throw new Error('Lead not found')
      const patch: Record<string, unknown> = {}
      if (['new', 'contacted', 'qualified', 'quoted', 'won', 'lost'].includes(String(input.status))) patch.status = input.status
      if (['hot', 'warm', 'cold'].includes(String(input.score))) patch.score = input.score
      const next = iso(input.next_followup_at)
      if (next) patch.next_followup_at = next
      if (Object.keys(patch).length) {
        const { error } = await db.from('leads').update(patch).eq('id', lead.id)
        if (error) throw new Error(error.message)
        if (patch.status && patch.status !== lead.status) {
          await logActivity(db as never, { accountId: ctx.accountId, leadId: lead.id as string, kind: 'status', body: `Status → ${patch.status} (Ask AI)`, userId: ctx.userId })
        }
      }
      const note = text(input.add_note, 4000)
      if (note) await logActivity(db as never, { accountId: ctx.accountId, leadId: lead.id as string, kind: 'note', body: note, userId: ctx.userId })
      return { ok: true, message: `Updated ${lead.name}`, link: `/leads/${lead.id}` }
    }
    case 'create_lead': {
      const name = text(input.name, 120)
      if (!name) throw new Error('A name is needed')
      const phone = cleanPhone(text(input.phone, 40))
      const { data, error } = await db
        .from('leads')
        .insert({
          account_id: ctx.accountId,
          name,
          phone,
          email: cleanEmail(text(input.email, 200)),
          company: text(input.company, 160),
          country: text(input.country, 80) ?? countryFromPhone(phone),
          interest: text(input.interest, 500),
          score: ['hot', 'warm', 'cold'].includes(String(input.score)) ? input.score : 'warm',
          status: 'new',
          source: 'other',
          source_detail: 'Ask AI',
          created_by: ctx.userId,
        })
        .select('id')
        .single()
      if (error) throw new Error(error.message)
      await logActivity(db as never, { accountId: ctx.accountId, leadId: data.id as string, kind: 'created', body: 'Added with Ask AI', userId: ctx.userId })
      return { ok: true, message: `Lead ${name} added`, link: `/leads/${data.id}` }
    }
    case 'create_task': {
      const title = text(input.title, 200)
      if (!title) throw new Error('A title is needed')
      let leadId: string | null = null
      if (isUuid(input.lead_id)) {
        const { data } = await db.from('leads').select('id').eq('account_id', ctx.accountId).eq('id', input.lead_id).maybeSingle()
        leadId = (data?.id as string) ?? null
      }
      const { error } = await db.from('tasks').insert({
        account_id: ctx.accountId,
        title,
        notes: text(input.notes, 2000),
        due_at: iso(input.due_at),
        priority: ['low', 'normal', 'high'].includes(String(input.priority)) ? input.priority : 'normal',
        lead_id: leadId,
        assigned_to: ctx.userId,
        created_by: ctx.userId,
        source: 'manual',
      })
      if (error) throw new Error(error.message)
      if (leadId) await logActivity(db as never, { accountId: ctx.accountId, leadId, kind: 'task', body: title, userId: ctx.userId })
      return { ok: true, message: `Task added: ${title}`, link: '/tasks' }
    }
    case 'send_whatsapp_message': {
      const body = text(input.text, 4000)
      if (!isUuid(input.conversation_id) || !body) throw new Error('A chat and a message are needed')
      const { data: conv } = await db.from('conversations').select('id').eq('account_id', ctx.accountId).eq('id', input.conversation_id).maybeSingle()
      if (!conv) throw new Error('Chat not found')
      await sendMessageToConversation(db, ctx.accountId, { conversationId: conv.id as string, messageType: 'text', contentText: body })
      return { ok: true, message: 'Message sent', link: `/inbox?c=${conv.id}` }
    }
  }
  throw new Error('Unknown action')
}
