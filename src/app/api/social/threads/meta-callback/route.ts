import { NextResponse } from 'next/server'
import { randomUUID } from 'node:crypto'

/**
 * Uninstall and data-deletion callbacks Meta requires for the Threads
 * use case. A user removing the app from Threads simply stops working
 * at the next post (the token is revoked); there is no other Threads
 * data stored about them beyond the connection row.
 */
export async function POST() {
  const code = randomUUID()
  return NextResponse.json({ url: 'https://crm.arrowexim.com/social', confirmation_code: code })
}

export async function GET() {
  return NextResponse.json({ ok: true })
}
