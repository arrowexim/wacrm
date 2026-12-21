// WhatsApp inbox: conversations, messages, sending.

import { resolveConversationByPhone } from '@/lib/whatsapp/resolve-conversation';
import { sendMessageToConversation, validateSendMessageParams, SendMessageError } from '@/lib/whatsapp/send-message';
import { S, ToolError, bool, check, id, likeTerm, limit, oneOf, reqStr, str, strList, type ToolContext, type ToolDef } from '../types';

async function send(ctx: ToolContext, conversationIdOrNull: string | undefined, phone: string | undefined, params: {
  messageType: string; contentText?: string | null; mediaUrl?: string | null; filename?: string | null;
  templateName?: string | null; templateLanguage?: string | null; templateParams?: string[];
}) {
  try {
    validateSendMessageParams(params);
    let conversationId = conversationIdOrNull;
    if (!conversationId) {
      if (!phone) throw new ToolError('Give conversation_id or phone');
      const r = await resolveConversationByPhone(ctx.db, ctx.accountId, phone, null);
      conversationId = r.conversationId;
    } else {
      const { data } = await ctx.db.from('conversations').select('id').eq('account_id', ctx.accountId).eq('id', conversationId).maybeSingle();
      if (!data) throw new ToolError('Conversation not found');
    }
    const res = await sendMessageToConversation(ctx.db, ctx.accountId, { conversationId, senderId: ctx.userId, ...params });
    // Sent by Claude, not typed by a person: mark it so the WhatsApp bot
    // doesn't treat it as a team reply and go quiet in this chat.
    await ctx.db.from('messages').update({ ai_generated: true }).eq('id', res.messageId);
    return { sent: true, conversation_id: conversationId, message_id: res.messageId };
  } catch (err) {
    if (err instanceof SendMessageError) throw new ToolError(`${err.message} (${err.code})`);
    throw err;
  }
}

export const whatsappTools: ToolDef[] = [
  {
    name: 'list_conversations',
    title: 'List WhatsApp conversations',
    description: 'WhatsApp chats, most recent first, with the contact and last message. Filter by status, unread or contact text.',
    readOnly: true,
    inputSchema: S.obj({
      status: S.enum(['open', 'pending', 'closed'], 'Chat status'),
      unread_only: S.bool('Only chats with unread messages'),
      query: S.str('Contact name or phone'),
      limit: S.limit,
    }),
    async handler(a, { db, accountId }) {
      const q = str(a, 'query', 100);
      let query = db
        .from('conversations')
        .select(`id, status, unread_count, last_message_text, last_message_at, last_inbound_at, ai_autoreply_disabled, contact:contacts${q ? '!inner' : ''}(id, name, phone)`)
        .eq('account_id', accountId)
        .order('last_message_at', { ascending: false, nullsFirst: false })
        .limit(limit(a));
      const status = oneOf(a, 'status', ['open', 'pending', 'closed'] as const);
      if (status) query = query.eq('status', status);
      if (bool(a, 'unread_only')) query = query.gt('unread_count', 0);
      if (q) {
        const t = likeTerm(q);
        query = query.or(`name.ilike.${t},phone.ilike.${t}`, { referencedTable: 'contacts' });
      }
      const { data, error } = await query;
      check(error, 'list conversations');
      return data ?? [];
    },
  },
  {
    name: 'get_messages',
    title: 'Read a WhatsApp conversation',
    description: 'Recent messages in one chat, oldest first. sender_type is contact (buyer), agent/user (us) or bot.',
    readOnly: true,
    inputSchema: S.obj({ conversation_id: S.id('Conversation id'), limit: { ...S.limit, description: 'How many recent messages (default 30)' } }, ['conversation_id']),
    async handler(a, { db, accountId }) {
      const cid = id(a, 'conversation_id', true);
      const { data: conv } = await db.from('conversations').select('id, status, contact:contacts(id, name, phone)').eq('account_id', accountId).eq('id', cid).maybeSingle();
      if (!conv) throw new ToolError('Conversation not found');
      const { data, error } = await db
        .from('messages')
        .select('id, sender_type, content_type, content_text, media_url, template_name, status, ai_generated, created_at')
        .eq('conversation_id', cid)
        .order('created_at', { ascending: false })
        .limit(limit(a, 30, 200));
      check(error, 'read messages');
      return { conversation: conv, messages: (data ?? []).reverse() };
    },
  },
  {
    name: 'send_whatsapp_message',
    title: 'Send a WhatsApp message',
    description:
      'Send a text (and optional image/document link) to a buyer on WhatsApp, as the business. Only works within 24 hours of the buyer\'s last message; outside that window use send_whatsapp_template. Always show the exact text to the user and get their OK before calling.',
    external: true,
    inputSchema: S.obj({
      conversation_id: S.id('Chat to reply in'),
      phone: S.str('Or a phone number (+country code) to message'),
      text: S.str('Message text (caption when media_url is given)'),
      media_url: S.str('Optional https link to an image or PDF to attach'),
      media_type: S.enum(['image', 'document', 'video'], 'Type of media_url (default image)'),
    }, ['text']),
    async handler(a, ctx) {
      const mediaUrl = str(a, 'media_url', 1000);
      const type = mediaUrl ? (oneOf(a, 'media_type', ['image', 'document', 'video'] as const) ?? 'image') : 'text';
      return send(ctx, id(a, 'conversation_id'), str(a, 'phone', 40), {
        messageType: type,
        contentText: reqStr(a, 'text', 4096),
        mediaUrl: mediaUrl ?? null,
        filename: type === 'document' ? 'document.pdf' : null,
      });
    },
  },
  {
    name: 'list_whatsapp_templates',
    title: 'List WhatsApp templates',
    description: 'Approved message templates that can be sent outside the 24-hour window. {{1}}, {{2}} in the body are the params.',
    readOnly: true,
    inputSchema: S.obj({ include_unapproved: S.bool('Also show draft/pending/rejected') }),
    async handler(a, { db, accountId }) {
      let q = db.from('message_templates').select('id, name, category, language, body_text, header_type, footer_text, status').eq('account_id', accountId).order('name');
      if (!bool(a, 'include_unapproved')) q = q.ilike('status', 'approved');
      const { data, error } = await q;
      check(error, 'list templates');
      return data ?? [];
    },
  },
  {
    name: 'send_whatsapp_template',
    title: 'Send a WhatsApp template',
    description: 'Send an approved template message (works any time, also to new numbers). Show the filled-in text to the user and get their OK first.',
    external: true,
    inputSchema: S.obj({
      conversation_id: S.id('Chat to send in'),
      phone: S.str('Or a phone number (+country code)'),
      template_name: S.str('Template name from list_whatsapp_templates'),
      language: S.str('Template language code, e.g. en_US'),
      params: S.list('Values for {{1}}, {{2}}… in order'),
    }, ['template_name']),
    async handler(a, ctx) {
      const name = reqStr(a, 'template_name', 200);
      let language = str(a, 'language', 20);
      if (!language) {
        const { data } = await ctx.db.from('message_templates').select('language').eq('account_id', ctx.accountId).eq('name', name).limit(1).maybeSingle();
        language = (data?.language as string | undefined) ?? 'en_US';
      }
      return send(ctx, id(a, 'conversation_id'), str(a, 'phone', 40), {
        messageType: 'template',
        templateName: name,
        templateLanguage: language,
        templateParams: strList(a, 'params', 20) ?? [],
      });
    },
  },
  {
    name: 'update_conversation',
    title: 'Update a conversation',
    description: 'Close, reopen or mark a chat pending, mark it read, or turn the AI auto-reply off/on for this buyer.',
    inputSchema: S.obj({
      conversation_id: S.id('Conversation id'),
      status: S.enum(['open', 'pending', 'closed'], 'New status'),
      mark_read: S.bool('Clear the unread count'),
      ai_autoreply: S.bool('false = stop the AI bot replying in this chat'),
    }, ['conversation_id']),
    async handler(a, { db, accountId }) {
      const cid = id(a, 'conversation_id', true);
      const patch: Record<string, unknown> = {};
      const status = oneOf(a, 'status', ['open', 'pending', 'closed'] as const);
      if (status) patch.status = status;
      if (bool(a, 'mark_read')) patch.unread_count = 0;
      const ai = bool(a, 'ai_autoreply');
      if (ai !== undefined) {
        patch.ai_autoreply_disabled = !ai;
        if (!ai) patch.ai_handoff_summary = null; // hard off, not a bot handoff
      }
      if (!Object.keys(patch).length) throw new ToolError('Nothing to change');
      const { data, error } = await db.from('conversations').update({ ...patch, updated_at: new Date().toISOString() }).eq('account_id', accountId).eq('id', cid).select('id');
      check(error, 'update the conversation');
      if (!data?.length) throw new ToolError('Conversation not found');
      return { conversation_id: cid, updated: Object.keys(patch) };
    },
  },
];
