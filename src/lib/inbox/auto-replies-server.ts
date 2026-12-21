import type { SupabaseClient } from '@supabase/supabase-js'
import { engineSendText } from '@/lib/flows/meta-send'
import { cleanAutoReplies, decideAutoReplies, type AutoReplySettings } from './auto-replies'

export async function loadAutoReplies(db: SupabaseClient, accountId: string): Promise<AutoReplySettings> {
  const { data } = await db.from('inbox_settings').select('auto_replies').eq('account_id', accountId).maybeSingle()
  return cleanAutoReplies((data as { auto_replies?: unknown } | null)?.auto_replies)
}

/**
 * Runs the workspace's automatic replies for one inbound message. Returns
 * consumed: true for STOP / START, so no flow, automation or AI answers
 * after it. Never throws: a failed send must not break the webhook.
 */
export async function runAutoReplies(
  db: SupabaseClient,
  args: { accountId: string; userId: string; contactId: string; conversationId: string; text: string; isFirstInbound: boolean },
): Promise<{ consumed: boolean }> {
  try {
    const settings = await loadAutoReplies(db, args.accountId)
    const [{ data: contact }, { data: convo }] = await Promise.all([
      db.from('contacts').select('opted_out_at').eq('id', args.contactId).maybeSingle(),
      db.from('conversations').select('away_sent_at').eq('id', args.conversationId).maybeSingle(),
    ])
    const decision = decideAutoReplies({
      settings,
      text: args.text,
      isFirstInbound: args.isFirstInbound,
      optedOut: !!(contact as { opted_out_at?: string | null } | null)?.opted_out_at,
      awaySentAt: (convo as { away_sent_at?: string | null } | null)?.away_sent_at ?? null,
    })
    const send = (text: string) =>
      engineSendText({ accountId: args.accountId, userId: args.userId, conversationId: args.conversationId, contactId: args.contactId, text })

    if (decision.kind === 'stop' || decision.kind === 'start') {
      const { error } = await db
        .from('contacts')
        .update({ opted_out_at: decision.kind === 'stop' ? new Date().toISOString() : null })
        .eq('id', args.contactId)
        .eq('account_id', args.accountId)
      // Before migration 124 the column is missing: say nothing rather than promise an opt-out we can't keep.
      if (error) return { consumed: false }
      await send(decision.reply).catch((err) => console.error('[auto-replies] opt-out reply failed:', err))
      return { consumed: true }
    }

    for (const text of decision.texts) {
      await send(text).catch((err) => console.error('[auto-replies] send failed:', err))
    }
    if (decision.away) {
      await db.from('conversations').update({ away_sent_at: new Date().toISOString() }).eq('id', args.conversationId)
    }
    return { consumed: false }
  } catch (err) {
    console.error('[auto-replies] failed:', err)
    return { consumed: false }
  }
}
