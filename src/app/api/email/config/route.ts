import { NextResponse } from 'next/server'
import { getCurrentAccount, requireRole, toErrorResponse } from '@/lib/auth/account'
import { checkRateLimit, rateLimitResponse, RATE_LIMITS } from '@/lib/rate-limit'
import { encrypt, decrypt } from '@/lib/whatsapp/encryption'
import { sesAccountInfo } from '@/lib/email/ses'

export const runtime = 'nodejs'

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/
const REGIONS = /^[a-z]{2}-[a-z]+-\d$/

/** GET /api/email/config — settings (secret never returned) + live SES status. */
export async function GET() {
  try {
    const { supabase, accountId } = await getCurrentAccount()
    const { data } = await supabase
      .from('email_sender_configs')
      .select('region, access_key_id, secret_key, from_email, from_name, reply_to, footer_address, configuration_set, max_per_second, is_active')
      .eq('account_id', accountId)
      .maybeSingle()
    if (!data) return NextResponse.json({ configured: false })

    let ses = null
    let sesError: string | null = null
    try {
      ses = await sesAccountInfo({
        region: data.region,
        accessKeyId: data.access_key_id,
        secretAccessKey: decrypt(data.secret_key),
        fromEmail: data.from_email,
      })
    } catch (err) {
      sesError = (err as Error).message
    }
    const { secret_key, access_key_id, ...safe } = data
    void secret_key
    return NextResponse.json({
      configured: true,
      ...safe,
      access_key_hint: `${access_key_id.slice(0, 4)}…${access_key_id.slice(-4)}`,
      ses,
      ses_error: sesError,
    })
  } catch (err) {
    return toErrorResponse(err)
  }
}

/**
 * POST /api/email/config (admin+)
 * Body: { region, access_key_id?, secret_key?, from_email, from_name, reply_to?,
 *         footer_address, configuration_set?, max_per_second?, is_active? }
 * New keys are checked against SES before they are saved.
 */
export async function POST(request: Request) {
  try {
    const { supabase, accountId, userId } = await requireRole('admin')
    const limit = checkRateLimit(`email-config:${userId}`, RATE_LIMITS.adminAction)
    if (!limit.success) return rateLimitResponse(limit)

    const b = (await request.json().catch(() => null)) as Record<string, unknown> | null
    if (!b) return NextResponse.json({ error: 'Invalid request.' }, { status: 400 })
    const str = (k: string) => (typeof b[k] === 'string' ? (b[k] as string).trim() : '')

    const region = str('region') || 'us-east-1'
    if (!REGIONS.test(region)) return NextResponse.json({ error: 'Region looks wrong (e.g. us-east-1, ap-south-1).' }, { status: 400 })
    const fromEmail = str('from_email').toLowerCase()
    if (!EMAIL_RE.test(fromEmail)) return NextResponse.json({ error: 'Enter the From email address.' }, { status: 400 })
    const replyTo = str('reply_to').toLowerCase() || null
    if (replyTo && !EMAIL_RE.test(replyTo)) return NextResponse.json({ error: 'Reply-to address looks wrong.' }, { status: 400 })
    const footer = str('footer_address')
    if (!footer) return NextResponse.json({ error: 'Add your business postal address — the law requires it in marketing emails.' }, { status: 400 })
    let perSec = Math.floor(Number(b.max_per_second ?? 10))
    if (!Number.isFinite(perSec)) perSec = 10
    perSec = Math.min(200, Math.max(1, perSec))

    const { data: existing } = await supabase
      .from('email_sender_configs')
      .select('access_key_id, secret_key')
      .eq('account_id', accountId)
      .maybeSingle()

    const newKeyId = str('access_key_id')
    const newSecret = str('secret_key')
    if (!existing && (!newKeyId || !newSecret)) {
      return NextResponse.json({ error: 'Paste your AWS access key ID and secret access key.' }, { status: 400 })
    }
    const keyId = newKeyId || existing!.access_key_id
    let secret: string
    try {
      secret = newSecret || decrypt(existing!.secret_key)
    } catch {
      return NextResponse.json({ error: 'Re-enter the secret access key.' }, { status: 400 })
    }

    let ses
    try {
      ses = await sesAccountInfo({ region, accessKeyId: keyId, secretAccessKey: secret, fromEmail })
    } catch (err) {
      return NextResponse.json({ error: `Amazon SES rejected these keys: ${(err as Error).message}` }, { status: 400 })
    }

    const row: Record<string, unknown> = {
      provider: 'ses',
      region,
      access_key_id: keyId,
      from_email: fromEmail,
      from_name: str('from_name'),
      reply_to: replyTo,
      footer_address: footer,
      configuration_set: str('configuration_set') || null,
      max_per_second: Math.min(perSec, Math.max(1, Math.floor(ses.maxSendRate || perSec))),
      is_active: b.is_active !== false,
    }
    if (newSecret || !existing) row.secret_key = encrypt(secret)

    const { error } = existing
      ? await supabase.from('email_sender_configs').update(row).eq('account_id', accountId)
      : await supabase.from('email_sender_configs').insert({ ...row, account_id: accountId, created_by: userId })
    if (error) {
      console.error('[email/config] save error:', error)
      return NextResponse.json({ error: 'Could not save email settings.' }, { status: 500 })
    }
    return NextResponse.json({ ok: true, ses })
  } catch (err) {
    return toErrorResponse(err)
  }
}

export async function DELETE() {
  try {
    const { supabase, accountId } = await requireRole('admin')
    await supabase.from('email_sender_configs').delete().eq('account_id', accountId)
    return NextResponse.json({ ok: true })
  } catch (err) {
    return toErrorResponse(err)
  }
}
