// ============================================================
// Ask AI: the tools Claude can use inside the CRM.
//
// • READ tools run straight away with the signed-in user's
//   RLS-scoped client, so the assistant only ever sees this account.
// • ACTION tools never run inside the model loop. They come back to
//   the browser as a proposal; the user taps Confirm and the action
//   runs through /api/ai/assistant/execute (agent role or higher).
// ============================================================

import type { SupabaseClient } from '@supabase/supabase-js'

type Db = SupabaseClient

export interface ToolDef {
  name: string
  description: string
  input_schema: Record<string, unknown>
}

const str = (description: string) => ({ type: 'string', description })
const int = (description: string) => ({ type: 'integer', description })
const obj = (properties: Record<string, unknown>, required: string[] = []) => ({ type: 'object', properties, required })

export const READ_TOOLS: ToolDef[] = [
  {
    name: 'business_overview',
    description:
      'Snapshot of the business right now: open leads by status, hot leads, chats waiting for a reply, orders and sales in the last 30 days, unpaid invoices, low-stock items, overdue tasks. Use it for "how is business", "what should I do today" and similar.',
    input_schema: obj({}),
  },
  {
    name: 'find_leads',
    description: 'Search leads (possible buyers). Filter by text (name, company, phone, email, country, interest), status or score.',
    input_schema: obj({
      search: str('Text to look for'),
      status: { type: 'string', enum: ['new', 'contacted', 'qualified', 'quoted', 'won', 'lost', 'open'], description: '"open" means not won or lost' },
      score: { type: 'string', enum: ['hot', 'warm', 'cold'] },
      limit: int('Max rows, default 15, up to 40'),
    }),
  },
  {
    name: 'lead_details',
    description: 'Everything about one lead: details, what they asked for, AI next step, and the latest activity history.',
    input_schema: obj({ lead_id: str('Lead id from find_leads') }, ['lead_id']),
  },
  {
    name: 'find_contacts',
    description: 'Search saved contacts by name, phone, email or company.',
    input_schema: obj({ search: str('Text to look for'), limit: int('Max rows, default 15, up to 40') }, ['search']),
  },
  {
    name: 'recent_chats',
    description: 'Latest WhatsApp chats with the last message. waiting_only=true returns only chats with unread customer messages.',
    input_schema: obj({ waiting_only: { type: 'boolean' }, search: str('Contact name or phone'), limit: int('Max rows, default 15, up to 40') }),
  },
  {
    name: 'chat_messages',
    description: 'The latest messages of one WhatsApp chat, oldest first.',
    input_schema: obj({ conversation_id: str('Chat id from recent_chats'), limit: int('Max messages, default 20, up to 40') }, ['conversation_id']),
  },
  {
    name: 'find_orders',
    description: 'Store and marketplace orders (Wix and other connected channels) from the last N days, with totals.',
    input_schema: obj({ days: int('Look back this many days, default 30, up to 365'), search: str('Buyer name, email or order number'), limit: int('Max rows, default 20, up to 50') }),
  },
  {
    name: 'find_invoices',
    description: 'Invoices and quotations. status: issued (unpaid), paid or void.',
    input_schema: obj({ status: { type: 'string', enum: ['issued', 'paid', 'void'] }, search: str('Buyer name, company or number'), limit: int('Max rows, default 20, up to 50') }),
  },
  {
    name: 'find_products',
    description: 'Products with their variants, price and stock. low_stock=true returns only variants at or below their low-stock level.',
    input_schema: obj({ search: str('Product name or SKU'), low_stock: { type: 'boolean' }, limit: int('Max products, default 15, up to 40') }),
  },
  {
    name: 'find_tasks',
    description: 'Open tasks and follow-ups. due: overdue, today, week, or all open.',
    input_schema: obj({ due: { type: 'string', enum: ['overdue', 'today', 'week', 'open'] }, limit: int('Max rows, default 20, up to 50') }),
  },
]

export const ACTION_TOOLS: ToolDef[] = [
  {
    name: 'update_lead',
    description:
      'PROPOSE a change to a lead (status, score, next follow-up date, or a note). Nothing changes until the user confirms.',
    input_schema: obj(
      {
        lead_id: str('Lead id'),
        status: { type: 'string', enum: ['new', 'contacted', 'qualified', 'quoted', 'won', 'lost'] },
        score: { type: 'string', enum: ['hot', 'warm', 'cold'] },
        next_followup_at: str('ISO date-time for the next follow-up'),
        add_note: str('A note to add to the lead history'),
      },
      ['lead_id'],
    ),
  },
  {
    name: 'create_lead',
    description: 'PROPOSE a new lead. Nothing is saved until the user confirms.',
    input_schema: obj(
      {
        name: str('Buyer name'),
        phone: str('Phone with country code, e.g. +15551234567'),
        email: str('Email'),
        company: str('Company'),
        country: str('Country'),
        interest: str('What they want'),
        score: { type: 'string', enum: ['hot', 'warm', 'cold'] },
      },
      ['name'],
    ),
  },
  {
    name: 'create_task',
    description: 'PROPOSE a task or reminder, optionally linked to a lead. Nothing is saved until the user confirms.',
    input_schema: obj(
      {
        title: str('What to do'),
        due_at: str('ISO date-time it is due'),
        lead_id: str('Lead id to link, if any'),
        priority: { type: 'string', enum: ['low', 'normal', 'high'] },
        notes: str('Extra details'),
      },
      ['title'],
    ),
  },
  {
    name: 'send_whatsapp_message',
    description:
      'PROPOSE a WhatsApp text reply in an existing chat. Only works if the customer wrote in the last 24 hours. Nothing is sent until the user confirms.',
    input_schema: obj({ conversation_id: str('Chat id'), text: str('The exact message to send') }, ['conversation_id', 'text']),
  },
]

export const ACTION_NAMES = new Set(ACTION_TOOLS.map((t) => t.name))

const clamp = (v: unknown, def: number, max: number) => {
  const n = Math.floor(Number(v))
  return Number.isFinite(n) && n > 0 ? Math.min(n, max) : def
}
const like = (s: string) => `%${s.replace(/[%_,()]/g, ' ').trim()}%`
const isUuid = (v: unknown): v is string => typeof v === 'string' && /^[0-9a-f-]{36}$/i.test(v)

/** Run one read tool. Returns plain JSON for the model. */
export async function runReadTool(db: Db, accountId: string, name: string, input: Record<string, unknown>): Promise<unknown> {
  const now = new Date()
  switch (name) {
    case 'business_overview': {
      const since30 = new Date(now.getTime() - 30 * 864e5).toISOString()
      const count = async (q: PromiseLike<{ count: number | null }>) => (await q).count ?? 0
      const leadStatuses = ['new', 'contacted', 'qualified', 'quoted']
      const byStatus: Record<string, number> = {}
      for (const s of leadStatuses) {
        byStatus[s] = await count(db.from('leads').select('id', { count: 'exact', head: true }).eq('account_id', accountId).eq('status', s))
      }
      const hot = await count(
        db.from('leads').select('id', { count: 'exact', head: true }).eq('account_id', accountId).eq('score', 'hot').in('status', leadStatuses),
      )
      const waiting = await count(
        db.from('conversations').select('id', { count: 'exact', head: true }).eq('account_id', accountId).gt('unread_count', 0),
      )
      const { data: orders } = await db
        .from('channel_orders')
        .select('total, currency')
        .eq('account_id', accountId)
        .gte('ordered_at', since30)
        .limit(1000)
      const sales: Record<string, number> = {}
      for (const o of orders ?? []) sales[(o.currency as string) || '?'] = (sales[(o.currency as string) || '?'] ?? 0) + Number(o.total ?? 0)
      const { data: unpaid } = await db.from('invoices').select('total, currency').eq('account_id', accountId).eq('status', 'issued').limit(1000)
      const owed: Record<string, number> = {}
      for (const i of unpaid ?? []) owed[(i.currency as string) || '?'] = (owed[(i.currency as string) || '?'] ?? 0) + Number(i.total ?? 0)
      const { data: vars } = await db.from('product_variants').select('qty, low_stock_at').eq('account_id', accountId).not('low_stock_at', 'is', null).limit(1000)
      const lowStock = (vars ?? []).filter((v) => Number(v.qty) <= Number(v.low_stock_at)).length
      const overdue = await count(
        db.from('tasks').select('id', { count: 'exact', head: true }).eq('account_id', accountId).is('done_at', null).lt('due_at', now.toISOString()),
      )
      return {
        open_leads_by_status: byStatus,
        hot_open_leads: hot,
        chats_with_unread_messages: waiting,
        orders_last_30_days: orders?.length ?? 0,
        sales_last_30_days_by_currency: sales,
        unpaid_invoices: unpaid?.length ?? 0,
        unpaid_total_by_currency: owed,
        low_stock_variants: lowStock,
        overdue_tasks: overdue,
      }
    }
    case 'find_leads': {
      let q = db
        .from('leads')
        .select('id, name, company, country, phone, email, status, score, value, currency, source, source_detail, interest, next_followup_at, last_reply_at, created_at')
        .eq('account_id', accountId)
        .order('created_at', { ascending: false })
        .limit(clamp(input.limit, 15, 40))
      if (input.status === 'open') q = q.not('status', 'in', '(won,lost)')
      else if (typeof input.status === 'string') q = q.eq('status', input.status)
      if (typeof input.score === 'string') q = q.eq('score', input.score)
      if (typeof input.search === 'string' && input.search.trim()) {
        const s = like(input.search)
        q = q.or(`name.ilike.${s},company.ilike.${s},phone.ilike.${s},email.ilike.${s},country.ilike.${s},interest.ilike.${s}`)
      }
      const { data, error } = await q
      if (error) throw new Error(error.message)
      return data
    }
    case 'lead_details': {
      if (!isUuid(input.lead_id)) return { error: 'Unknown lead id' }
      const { data: lead } = await db.from('leads').select('*').eq('account_id', accountId).eq('id', input.lead_id).maybeSingle()
      if (!lead) return { error: 'Lead not found' }
      const { data: acts } = await db
        .from('lead_activities')
        .select('kind, body, created_at')
        .eq('lead_id', input.lead_id)
        .order('created_at', { ascending: false })
        .limit(15)
      return { lead, recent_activity: acts ?? [] }
    }
    case 'find_contacts': {
      const s = like(String(input.search ?? ''))
      const { data, error } = await db
        .from('contacts')
        .select('id, name, phone, email, company, created_at')
        .eq('account_id', accountId)
        .or(`name.ilike.${s},phone.ilike.${s},email.ilike.${s},company.ilike.${s}`)
        .limit(clamp(input.limit, 15, 40))
      if (error) throw new Error(error.message)
      return data
    }
    case 'recent_chats': {
      let q = db
        .from('conversations')
        .select('id, status, unread_count, last_message_text, last_message_at, ai_autoreply_disabled, contact:contacts(name, phone)')
        .eq('account_id', accountId)
        .order('last_message_at', { ascending: false, nullsFirst: false })
        .limit(clamp(input.limit, 15, 40))
      if (input.waiting_only) q = q.gt('unread_count', 0)
      const { data, error } = await q
      if (error) throw new Error(error.message)
      let rows = (data ?? []) as unknown as { contact?: { name?: string | null; phone?: string | null } | null }[]
      if (typeof input.search === 'string' && input.search.trim()) {
        const s = input.search.toLowerCase()
        rows = rows.filter((r) => `${r.contact?.name ?? ''} ${r.contact?.phone ?? ''}`.toLowerCase().includes(s))
      }
      return rows
    }
    case 'chat_messages': {
      if (!isUuid(input.conversation_id)) return { error: 'Unknown chat id' }
      const { data: conv } = await db.from('conversations').select('id').eq('account_id', accountId).eq('id', input.conversation_id).maybeSingle()
      if (!conv) return { error: 'Chat not found' }
      const { data } = await db
        .from('messages')
        .select('sender_type, content_type, content_text, created_at')
        .eq('conversation_id', input.conversation_id)
        .order('created_at', { ascending: false })
        .limit(clamp(input.limit, 20, 40))
      return (data ?? []).reverse().map((m) => ({ ...m, content_text: (m.content_text as string | null)?.slice(0, 1500) ?? null }))
    }
    case 'find_orders': {
      const since = new Date(now.getTime() - clamp(input.days, 30, 365) * 864e5).toISOString()
      let q = db
        .from('channel_orders')
        .select('id, number, status, payment_status, fulfillment_status, total, currency, buyer_name, buyer_email, country, items, ordered_at')
        .eq('account_id', accountId)
        .gte('ordered_at', since)
        .order('ordered_at', { ascending: false })
        .limit(clamp(input.limit, 20, 50))
      if (typeof input.search === 'string' && input.search.trim()) {
        const s = like(input.search)
        q = q.or(`buyer_name.ilike.${s},buyer_email.ilike.${s},number.ilike.${s}`)
      }
      const { data, error } = await q
      if (error) throw new Error(error.message)
      return (data ?? []).map((o) => ({ ...o, items: JSON.stringify(o.items ?? []).slice(0, 400) }))
    }
    case 'find_invoices': {
      let q = db
        .from('invoices')
        .select('id, kind, number, status, issued_on, due_on, currency, total, buyer_name, buyer_company, buyer_country')
        .eq('account_id', accountId)
        .order('issued_on', { ascending: false })
        .limit(clamp(input.limit, 20, 50))
      if (typeof input.status === 'string') q = q.eq('status', input.status)
      if (typeof input.search === 'string' && input.search.trim()) {
        const s = like(input.search)
        q = q.or(`buyer_name.ilike.${s},buyer_company.ilike.${s},number.ilike.${s}`)
      }
      const { data, error } = await q
      if (error) throw new Error(error.message)
      return data
    }
    case 'find_products': {
      if (input.low_stock) {
        const { data } = await db
          .from('product_variants')
          .select('name, sku, qty, low_stock_at, price, product:products(name)')
          .eq('account_id', accountId)
          .not('low_stock_at', 'is', null)
          .limit(1000)
        return (data ?? []).filter((v) => Number(v.qty) <= Number(v.low_stock_at)).slice(0, clamp(input.limit, 15, 40))
      }
      let q = db
        .from('products')
        .select('id, name, sku, category, price, price_currency, active, variants:product_variants(name, sku, price, qty, low_stock_at)')
        .eq('account_id', accountId)
        .order('name')
        .limit(clamp(input.limit, 15, 40))
      if (typeof input.search === 'string' && input.search.trim()) {
        const s = like(input.search)
        q = q.or(`name.ilike.${s},sku.ilike.${s},category.ilike.${s}`)
      }
      const { data, error } = await q
      if (error) throw new Error(error.message)
      return (data ?? []).map((p) => ({ ...p, variants: ((p.variants as unknown[]) ?? []).slice(0, 15) }))
    }
    case 'find_tasks': {
      let q = db
        .from('tasks')
        .select('id, title, notes, due_at, priority, lead_id, contact_id')
        .eq('account_id', accountId)
        .is('done_at', null)
        .order('due_at', { ascending: true, nullsFirst: false })
        .limit(clamp(input.limit, 20, 50))
      const end = new Date(now)
      if (input.due === 'overdue') q = q.lt('due_at', now.toISOString())
      else if (input.due === 'today') {
        end.setHours(23, 59, 59, 999)
        q = q.lte('due_at', end.toISOString())
      } else if (input.due === 'week') q = q.lte('due_at', new Date(now.getTime() + 7 * 864e5).toISOString())
      const { data, error } = await q
      if (error) throw new Error(error.message)
      return data
    }
    default:
      return { error: `Unknown tool ${name}` }
  }
}

/** One-line description of a proposed action, shown on the Confirm card. */
export function describeAction(name: string, input: Record<string, unknown>): string {
  switch (name) {
    case 'update_lead': {
      const parts = [
        input.status ? `status → ${input.status}` : '',
        input.score ? `score → ${input.score}` : '',
        input.next_followup_at ? `follow up ${new Date(String(input.next_followup_at)).toLocaleString()}` : '',
        input.add_note ? `note: "${String(input.add_note).slice(0, 120)}"` : '',
      ].filter(Boolean)
      return `Update lead: ${parts.join(', ') || 'no change'}`
    }
    case 'create_lead':
      return `New lead: ${input.name}${input.company ? ` (${input.company})` : ''}${input.country ? `, ${input.country}` : ''}`
    case 'create_task':
      return `New task: ${input.title}${input.due_at ? `, due ${new Date(String(input.due_at)).toLocaleString()}` : ''}`
    case 'send_whatsapp_message':
      return `Send on WhatsApp: "${String(input.text ?? '').slice(0, 300)}"`
    default:
      return name
  }
}
