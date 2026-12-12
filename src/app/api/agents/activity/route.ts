import { NextResponse } from 'next/server'
import { getCurrentAccount, toErrorResponse } from '@/lib/auth/account'
import { supabaseAdmin } from '@/lib/automations/admin-client'

export const dynamic = 'force-dynamic'

const DAY = 86_400_000
type Row = Record<string, unknown>
const one = <T,>(v: T | T[] | null | undefined): T | null => (Array.isArray(v) ? (v[0] ?? null) : (v ?? null))
const nameOf = (c: unknown) => {
  const x = one(c as { name?: string | null; phone?: string | null } | null)
  return x?.name || x?.phone || 'Buyer'
}

/**
 * GET /api/agents/activity
 * What each AI agent did today and this week, the chats waiting for a
 * person, follow-ups sent, and the tasks agents made and closed.
 */
export async function GET() {
  try {
    const { accountId } = await getCurrentAccount()
    const db = supabaseAdmin()
    const now = Date.now()
    const today = new Date(new Date().setHours(0, 0, 0, 0)).toISOString()
    const week = new Date(now - 7 * DAY).toISOString()

    const count = async (q: PromiseLike<{ count: number | null }>) => (await q).count ?? 0
    const convIds = async () => {
      const { data } = await db.from('conversations').select('id').eq('account_id', accountId).gte('last_message_at', week).limit(2000)
      return (data ?? []).map((r) => r.id as string)
    }
    const ids = await convIds()
    const botMsgs = async (from: string) => {
      let n = 0
      for (let i = 0; i < ids.length; i += 300) {
        n += await count(db.from('messages').select('id', { count: 'exact', head: true }).in('conversation_id', ids.slice(i, i + 300)).eq('ai_generated', true).gte('created_at', from))
      }
      return n
    }

    const [ai, sales, buyerSet, repliesToday, repliesWeek, linksToday, linksWeek, quoteFollowups, outbox, handed, tasksOpen, tasksDone, leadsDue] = await Promise.all([
      db.from('ai_configs').select('is_active, auto_reply_enabled').eq('account_id', accountId).maybeSingle(),
      db.from('sales_settings').select('followup_enabled').eq('account_id', accountId).maybeSingle(),
      db.from('buyer_agent_settings').select('service_on, reviews_on').eq('account_id', accountId).maybeSingle(),
      botMsgs(today),
      botMsgs(week),
      count(db.from('quotations').select('id', { count: 'exact', head: true }).eq('account_id', accountId).gte('created_at', today)),
      count(db.from('quotations').select('id', { count: 'exact', head: true }).eq('account_id', accountId).gte('created_at', week)),
      db
        .from('quotations')
        .select('id, total_usd, followups_sent, last_followup_at, status, contact:contacts(name, phone), conversation_id')
        .eq('account_id', accountId)
        .gte('last_followup_at', week)
        .order('last_followup_at', { ascending: false })
        .limit(30),
      db
        .from('buyer_outbox')
        .select('id, kind, status, body, created_at, sent_at, contact:contacts(name, phone)')
        .eq('account_id', accountId)
        .gte('created_at', week)
        .order('created_at', { ascending: false })
        .limit(30),
      db
        .from('conversations')
        .select('id, ai_handoff_summary, last_inbound_at, unread_count, contact:contacts(name, phone)')
        .eq('account_id', accountId)
        .eq('ai_autoreply_disabled', true)
        .gt('unread_count', 0)
        .gte('last_inbound_at', week)
        .order('last_inbound_at', { ascending: false })
        .limit(30),
      db
        .from('tasks')
        .select('id, title, notes, source, priority, due_at, created_at, contact_id')
        .eq('account_id', accountId)
        .neq('source', 'manual')
        .is('done_at', null)
        .order('created_at', { ascending: false })
        .limit(40),
      db
        .from('tasks')
        .select('id, title, source, done_at, created_at')
        .eq('account_id', accountId)
        .neq('source', 'manual')
        .gte('done_at', week)
        .order('done_at', { ascending: false })
        .limit(30),
      count(db.from('leads').select('id', { count: 'exact', head: true }).eq('account_id', accountId).lte('next_followup_at', new Date().toISOString()).not('status', 'in', '(won,lost)')),
    ])

    const openTasks = (tasksOpen.data ?? []) as Row[]
    const doneTasks = (tasksDone.data ?? []) as Row[]
    const bySource = (list: Row[], src: string[]) => list.filter((t) => src.includes(String(t.source))).length
    const handoffOpen = openTasks.filter((t) => t.source === 'handoff_agent' || String(t.notes ?? '').includes('/inbox?c='))
    const out = (outbox.data ?? []) as Row[]
    const followups = (quoteFollowups.data ?? []) as Row[]

    const agents = [
      {
        id: 'sales',
        name: 'Sales agent',
        does: 'Answers buyers on WhatsApp with prices, photos and payment links.',
        on: !!(ai.data?.is_active && ai.data?.auto_reply_enabled),
        today: `${repliesToday} replies · ${linksToday} quotes`,
        week: `${repliesWeek} replies · ${linksWeek} quotes`,
      },
      {
        id: 'handoff',
        name: 'Handoff desk',
        does: 'Turns chats the bot hands to you into tasks, alerts you, and closes them when you reply.',
        on: !!(ai.data?.is_active && ai.data?.auto_reply_enabled),
        today: `${handoffOpen.length} waiting for you`,
        week: `${doneTasks.filter((t) => t.source === 'handoff_agent' || String(t.title).startsWith('Reply to ')).length} answered`,
      },
      {
        id: 'followup',
        name: 'Follow-up agent',
        does: 'Reminds buyers about quotes and payment links they have not paid, and lists leads to chase.',
        on: !!sales.data?.followup_enabled,
        today: `${followups.filter((q) => String(q.last_followup_at) >= today).length} reminders · ${leadsDue} leads due`,
        week: `${followups.length} reminders`,
      },
      {
        id: 'service',
        name: 'Order & review agent',
        does: 'Drafts order-status replies and review requests for you to approve in Buyer messages.',
        on: !!(buyerSet.data?.service_on || buyerSet.data?.reviews_on),
        today: `${out.filter((o) => o.status === 'pending').length} drafts to approve`,
        week: `${out.filter((o) => o.status === 'sent').length} sent`,
      },
      {
        id: 'stock',
        name: 'Stock agent',
        does: 'Watches stock you manage and makes a task to restock what sells.',
        on: true,
        today: `${bySource(openTasks, ['stock_agent'])} restock tasks open`,
        week: `${bySource(doneTasks, ['stock_agent'])} done`,
      },
    ]

    const SOURCE_LABEL: Record<string, string> = {
      handoff_agent: 'Handoff desk',
      followup_agent: 'Follow-up agent',
      stock_agent: 'Stock agent',
      reorder: 'Reorder',
      standing_order: 'Standing order',
      complaint: 'Complaint',
      booking: 'Booking',
    }
    const label = (t: Row) => (String(t.notes ?? '').includes('/inbox?c=') ? 'Handoff desk' : SOURCE_LABEL[String(t.source)] ?? 'Agent')
    const chatOf = (t: Row) => String(t.notes ?? '').match(/\/inbox\?c=([0-9a-f-]{36})/)?.[1] ?? null

    return NextResponse.json(
      {
        agents,
        waiting: ((handed.data ?? []) as Row[]).map((c) => ({
          conversation_id: c.id,
          name: nameOf(c.contact),
          summary: c.ai_handoff_summary ?? null,
          unread: c.unread_count,
          since: c.last_inbound_at,
        })),
        followups: [
          ...followups.map((q) => ({
            kind: 'quote',
            name: nameOf(q.contact),
            detail: `Quote $${Number(q.total_usd).toFixed(0)} · reminder ${q.followups_sent}${q.status === 'paid' ? ' · paid ✓' : ''}`,
            at: q.last_followup_at,
            conversation_id: q.conversation_id ?? null,
          })),
          ...out.map((o) => ({
            kind: String(o.kind),
            name: nameOf(o.contact),
            detail: `${o.kind === 'order_status' ? 'Order update' : o.kind === 'review' ? 'Review request' : 'Offer'} · ${o.status}`,
            at: o.sent_at ?? o.created_at,
            conversation_id: null,
          })),
        ].sort((a, b) => String(b.at).localeCompare(String(a.at))),
        tasks: {
          open: openTasks.map((t) => ({ id: t.id, title: t.title, agent: label(t), priority: t.priority, due_at: t.due_at, conversation_id: chatOf(t) })),
          done: doneTasks.map((t) => ({ id: t.id, title: t.title, agent: label(t), done_at: t.done_at })),
        },
      },
      { headers: { 'Cache-Control': 'no-store' } },
    )
  } catch (err) {
    return toErrorResponse(err)
  }
}
