import { NextResponse } from 'next/server'
import { requireRole, toErrorResponse } from '@/lib/auth/account'
import { alertOwner } from '@/lib/sales/owner-alert'

/** "Send me a test alert" — only to the person who asked. */
export async function POST() {
  try {
    const ctx = await requireRole('viewer')
    const r = await alertOwner({
      accountId: ctx.accountId,
      onlyUserIds: [ctx.userId],
      kind: 'system',
      priority: 'high',
      title: 'Test alert from OrchidBird',
      message: 'Alerts are working. Tap to open your alerts.',
      click: '/notifications',
    })
    return NextResponse.json(r)
  } catch (err) {
    return toErrorResponse(err)
  }
}
