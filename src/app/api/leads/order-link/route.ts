import { NextResponse } from 'next/server'
import { getCurrentAccount, toErrorResponse } from '@/lib/auth/account'
import { orderFormLink } from '@/lib/leads/capture-data'

/** ?conversationId= → the order form link for that chat, or null when the quote page is off. */
export async function GET(request: Request) {
  try {
    const { supabase, accountId } = await getCurrentAccount()
    const id = new URL(request.url).searchParams.get('conversationId') ?? ''
    if (!/^[0-9a-f-]{36}$/i.test(id)) return NextResponse.json({ url: null })
    return NextResponse.json({ url: await orderFormLink(supabase, accountId, id) })
  } catch (err) {
    return toErrorResponse(err)
  }
}
