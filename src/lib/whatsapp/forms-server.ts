import { supabaseAdmin } from '@/lib/automations/admin-client'
import { decrypt } from '@/lib/whatsapp/encryption'

/** The WhatsApp account id and token used to publish forms. */
export async function waForForms(accountId: string) {
  const { data } = await supabaseAdmin().from('whatsapp_config').select('waba_id, access_token').eq('account_id', accountId).maybeSingle()
  if (!data?.waba_id || !data.access_token) return null
  try {
    return { wabaId: data.waba_id as string, token: decrypt(data.access_token as string) }
  } catch {
    return null
  }
}
