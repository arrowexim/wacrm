import { NextResponse } from 'next/server'
import { getCurrentAccount, requireRole, toErrorResponse } from '@/lib/auth/account'
import { supabaseAdmin } from '@/lib/automations/admin-client'
import { decrypt } from '@/lib/whatsapp/encryption'
import { cleanProfile, getProfile, getStanding, ProfileError, updateProfile, uploadProfilePhoto } from '@/lib/whatsapp/business-profile'

// The WhatsApp Business profile and the number's standing with Meta.
//   GET                      profile + standing (name review, quality, limit, green tick)
//   PUT  { about, description, address, email, websites, vertical }
//   POST multipart "photo"   new profile photo (JPG or PNG, square works best)

async function creds(accountId: string) {
  const { data } = await supabaseAdmin().from('whatsapp_config').select('phone_number_id, access_token').eq('account_id', accountId).maybeSingle()
  if (!data?.phone_number_id || !data.access_token) return null
  try {
    return { phoneNumberId: data.phone_number_id as string, token: decrypt(data.access_token as string) }
  } catch {
    return null
  }
}
const bad = (e: unknown) => NextResponse.json({ error: e instanceof Error ? e.message : 'Meta did not accept it.' }, { status: e instanceof ProfileError ? 400 : 502 })

export async function GET() {
  try {
    const { accountId } = await getCurrentAccount()
    const c = await creds(accountId)
    if (!c) return NextResponse.json({ whatsapp: false })
    const [profile, standing] = await Promise.all([getProfile(c.token, c.phoneNumberId).catch((e) => ({ error: e instanceof Error ? e.message : 'Could not read the profile.' })), getStanding(c.token, c.phoneNumberId)])
    return NextResponse.json({ whatsapp: true, profile, standing })
  } catch (e) {
    return toErrorResponse(e)
  }
}

export async function PUT(request: Request) {
  try {
    const { accountId } = await requireRole('admin')
    const c = await creds(accountId)
    if (!c) return NextResponse.json({ error: 'Connect WhatsApp first.' }, { status: 400 })
    const { profile, problems } = cleanProfile((await request.json().catch(() => ({}))) ?? {})
    if (problems.length) return NextResponse.json({ error: problems.join(' ') }, { status: 400 })
    await updateProfile(c.token, c.phoneNumberId, profile)
    return NextResponse.json({ ok: true })
  } catch (e) {
    return e instanceof ProfileError ? bad(e) : toErrorResponse(e)
  }
}

export async function POST(request: Request) {
  try {
    const { accountId } = await requireRole('admin')
    const c = await creds(accountId)
    if (!c) return NextResponse.json({ error: 'Connect WhatsApp first.' }, { status: 400 })
    const form = await request.formData().catch(() => null)
    const file = form?.get('photo')
    if (!(file instanceof File)) return NextResponse.json({ error: 'Choose a photo.' }, { status: 400 })
    try {
      const handle = await uploadProfilePhoto(c.token, new Uint8Array(await file.arrayBuffer()), file.type)
      await updateProfile(c.token, c.phoneNumberId, {}, handle)
    } catch (e) {
      return bad(e)
    }
    return NextResponse.json({ ok: true })
  } catch (e) {
    return e instanceof ProfileError ? bad(e) : toErrorResponse(e)
  }
}
