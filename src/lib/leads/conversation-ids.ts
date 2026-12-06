import type { SupabaseClient } from '@supabase/supabase-js'

/** Latest conversation id per contact, for "Open chat" links. */
export async function latestConversationIds(db: SupabaseClient, contactIds: string[]): Promise<Map<string, string>> {
  const ids = [...new Set(contactIds.filter(Boolean))]
  const out = new Map<string, string>()
  for (let i = 0; i < ids.length; i += 200) {
    const { data } = await db
      .from('conversations')
      .select('id, contact_id, last_message_at')
      .in('contact_id', ids.slice(i, i + 200))
      .order('last_message_at', { ascending: false, nullsFirst: false })
    for (const c of data ?? []) if (!out.has(c.contact_id)) out.set(c.contact_id, c.id)
  }
  return out
}
