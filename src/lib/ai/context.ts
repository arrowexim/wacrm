import type { SupabaseClient } from '@supabase/supabase-js'
import type { ChatMessage } from './types'
import { aiContextMessageLimit } from './defaults'

interface DbMessage {
  sender_type: 'customer' | 'agent' | 'bot'
  content_type: string | null
  content_text: string | null
}

const MEDIA_LABEL: Record<string, string> = {
  image: 'a photo',
  video: 'a video',
  audio: 'a voice note',
  document: 'a document',
  sticker: 'a sticker',
  location: 'a location',
}

/**
 * Turn one stored message into the text the model sees. Text is passed
 * through; media becomes a short marker plus its caption, so a buyer's
 * "How much is this?" under a photo is still answered (it used to be
 * dropped, and the bot went silent on photo questions).
 */
export function messageAsText(m: DbMessage): string | null {
  const text = m.content_text?.trim() ?? ''
  const type = m.content_type ?? 'text'
  if (type === 'text') return text || null
  if (type === 'template') return text ? `[template] ${text}` : null
  if (type === 'interactive') return text || null
  const what = MEDIA_LABEL[type]
  if (!what) return text || null
  // Our own outgoing photos carry the caption we sent: keep it short.
  if (m.sender_type !== 'customer') return text ? `[We sent ${what}: ${text.split('\n')[0]}]` : `[We sent ${what}]`
  return text ? `[Buyer sent ${what}] ${text}` : `[Buyer sent ${what} with no text]`
}

/**
 * Fetch the last N messages of a conversation and map them to the
 * provider-neutral chat shape. Customer messages become `user`; agent
 * and bot messages become `assistant`. Media is described in words (see
 * `messageAsText`) instead of being dropped.
 *
 * Ordered oldest-first (chronological) so the transcript reads
 * naturally and the most recent customer message lands last.
 */
export async function buildConversationContext(
  db: SupabaseClient,
  conversationId: string,
  limit: number = aiContextMessageLimit(),
): Promise<ChatMessage[]> {
  const { data, error } = await db
    .from('messages')
    .select('sender_type, content_type, content_text')
    .eq('conversation_id', conversationId)
    .order('created_at', { ascending: false })
    .limit(limit)

  if (error) throw error

  const rows = ((data ?? []) as DbMessage[]).reverse()
  const out: ChatMessage[] = []
  for (const m of rows) {
    const content = messageAsText(m)
    if (!content) continue
    const role = m.sender_type === 'customer' ? 'user' : 'assistant'
    // Consecutive same-role turns (a photo and its follow-up text) are
    // merged so providers that require alternating roles accept them.
    const last = out[out.length - 1]
    if (last && last.role === role) last.content = `${last.content}\n${content}`
    else out.push({ role, content })
  }
  return out
}
