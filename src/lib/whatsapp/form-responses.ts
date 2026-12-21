// Saves a WhatsApp Form a buyer filled in, fills in the contact's email
// when it was empty, and tells the team. Never throws.

import type { SupabaseClient } from '@supabase/supabase-js'
import { alertOwner } from '@/lib/sales/owner-alert'
import { formIdFromToken, type FormField } from './forms'

export async function saveFormResponse(
  db: SupabaseClient,
  o: { accountId: string; token: string | null; answers: Record<string, string>; messageId: string; contactId: string; conversationId: string; contactName: string | null },
): Promise<void> {
  try {
    let formId = formIdFromToken(o.token)
    type Form = { id: string; name: string; fields: FormField[] }
    const form: Form | null = formId
      ? (((await db.from('whatsapp_forms').select('id, name, fields').eq('id', formId).eq('account_id', o.accountId).maybeSingle()).data as Form | null) ?? null)
      : null
    if (!form) formId = null
    const { error } = await db.from('form_responses').insert({
      account_id: o.accountId,
      form_id: formId,
      contact_id: o.contactId,
      conversation_id: o.conversationId,
      answers: o.answers,
      source_message_id: o.messageId,
    })
    if (error) {
      if (!/duplicate|unique/i.test(error.message)) console.warn('[forms] response not saved', error.message)
      return
    }
    // An email from the form fills the contact's email only when it has none.
    const emailKey = form?.fields.find((x) => x.type === 'email')?.key
    const email = emailKey ? o.answers[emailKey] : undefined
    if (email && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      await db.from('contacts').update({ email: email.slice(0, 254) }).eq('id', o.contactId).eq('account_id', o.accountId).is('email', null).then(() => undefined, () => undefined)
    }
    await alertOwner({
      accountId: o.accountId,
      kind: 'lead',
      priority: 'default',
      title: `${o.contactName ?? 'A buyer'} filled in ${form ? `"${form.name}"` : 'a form'}`,
      message: Object.entries(o.answers).slice(0, 6).map(([k, v]) => `${form?.fields.find((x) => x.key === k)?.label ?? k}: ${v}`).join(' · ').slice(0, 900),
      click: '/inbox',
    }).catch(() => undefined)
  } catch (e) {
    console.warn('[forms] response failed', e)
  }
}
