// The address buyer links use: the business's own domain when it has one.
import { NextResponse } from 'next/server'
import { getCurrentAccount, toErrorResponse } from '@/lib/auth/account'
import { supabaseAdmin } from '@/lib/automations/admin-client'
import { buyerOrigin } from '@/lib/store/domains'

export async function GET() {
  try {
    const { accountId } = await getCurrentAccount()
    return NextResponse.json({ origin: await buyerOrigin(supabaseAdmin(), accountId) })
  } catch (err) {
    return toErrorResponse(err)
  }
}
