// Some gateways (PayGlocal) send the buyer back with a form POST rather than a
// link. Pages only answer GET, so this turns the POST into a plain redirect to
// the store's own return page, which then asks the gateway whether it was paid.
// Only paths on this site are allowed, never another address.

import { NextResponse } from 'next/server'
import { safeReturnPath } from '@/lib/store/pay-return'

function back(request: Request) {
  const url = new URL(request.url)
  const to = safeReturnPath(url.searchParams.get('to'))
  return NextResponse.redirect(new URL(to ?? '/', url.origin), 303)
}

export const POST = back
export const GET = back
