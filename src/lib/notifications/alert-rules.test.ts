import { describe, expect, it } from 'vitest'
import { DEFAULT_PREFS, deliveryFor, inQuietHours, localMinutes, minutesToTime, roleGets, timeToMinutes } from './alert-rules'
import { fcmPayload, readServiceAccount } from './fcm'
import { toAppPath } from '@/lib/sales/owner-alert'

// 2026-12-07 17:30 UTC = 23:00 in India
const night = new Date('2026-12-07T17:30:00Z')
const day = new Date('2026-12-07T06:30:00Z') // 12:00 India

describe('roles', () => {
  it('owners and admins get everything, agents only buyer hand-offs, viewers nothing', () => {
    expect(roleGets('owner', 'payment')).toBe(true)
    expect(roleGets('admin', 'lead')).toBe(true)
    expect(roleGets('agent', 'buyer')).toBe(true)
    expect(roleGets('agent', 'order')).toBe(false)
    expect(roleGets('viewer', 'buyer')).toBe(false)
  })
})

describe('quiet hours', () => {
  const q = { ...DEFAULT_PREFS, quiet_enabled: true, quiet_start: 22 * 60, quiet_end: 7 * 60 }
  it('reads local time', () => {
    expect(localMinutes(night, 'Asia/Kolkata')).toBe(23 * 60)
  })
  it('wraps past midnight', () => {
    expect(inQuietHours(q, night)).toBe(true)
    expect(inQuietHours(q, day)).toBe(false)
    expect(inQuietHours({ ...q, quiet_enabled: false }, night)).toBe(false)
  })
  it('works for a same-day window', () => {
    expect(inQuietHours({ ...q, quiet_start: 11 * 60, quiet_end: 13 * 60 }, day)).toBe(true)
  })
})

describe('deliveryFor', () => {
  it('rings the phone by default', () => {
    expect(deliveryFor(DEFAULT_PREFS, 'owner', 'order', 'default', day)).toEqual({ bell: true, push: true })
  })
  it('muted kinds go nowhere, silent kinds only to the bell', () => {
    expect(deliveryFor({ ...DEFAULT_PREFS, muted_kinds: ['lead'] }, 'owner', 'lead', 'default', day)).toEqual({ bell: false, push: false })
    expect(deliveryFor({ ...DEFAULT_PREFS, silent_kinds: ['lead'] }, 'owner', 'lead', 'default', day)).toEqual({ bell: true, push: false })
  })
  it('quiet hours hold normal alerts but let urgent ones ring if allowed', () => {
    const q = { ...DEFAULT_PREFS, quiet_enabled: true }
    expect(deliveryFor(q, 'owner', 'lead', 'default', night).push).toBe(false)
    expect(deliveryFor(q, 'owner', 'payment', 'high', night).push).toBe(true)
    expect(deliveryFor({ ...q, quiet_allow_urgent: false }, 'owner', 'payment', 'high', night).push).toBe(false)
  })
  it('phone off keeps the bell', () => {
    expect(deliveryFor({ ...DEFAULT_PREFS, push_enabled: false }, 'owner', 'order', 'high', day)).toEqual({ bell: true, push: false })
  })
})

describe('time helpers', () => {
  it('round-trips', () => {
    expect(minutesToTime(420)).toBe('07:00')
    expect(timeToMinutes('22:30')).toBe(1350)
    expect(timeToMinutes('25:00')).toBeNull()
  })
})

describe('fcm', () => {
  it('reads plain and base64 service accounts', () => {
    const sa = { project_id: 'p', client_email: 'e@x', private_key: '-----BEGIN PRIVATE KEY-----\\nabc\\n-----END PRIVATE KEY-----\\n' }
    expect(readServiceAccount(JSON.stringify(sa))?.private_key).toContain('\nabc\n')
    expect(readServiceAccount(Buffer.from(JSON.stringify(sa)).toString('base64'))?.project_id).toBe('p')
    expect(readServiceAccount('nonsense')).toBeNull()
    expect(readServiceAccount('')).toBeNull()
  })
  it('builds an urgent Android message', () => {
    const m = fcmPayload('tok', { title: 'Paid', body: 'x', link: 'https://crm.arrowexim.com/export', priority: 'high', kind: 'payment', notificationId: 'n1' })
    expect(m.message.android.priority).toBe('HIGH')
    expect(m.message.android.notification.channel_id).toBe('sellora_urgent')
    expect(m.message.data).toEqual({ link: 'https://crm.arrowexim.com/export', kind: 'payment', id: 'n1' })
  })
})

describe('toAppPath', () => {
  it('turns our own links into in-app paths and keeps others', () => {
    expect(toAppPath('https://crm.arrowexim.com/inbox?c=1')).toBe('/inbox?c=1')
    expect(toAppPath('/leads')).toBe('/leads')
    expect(toAppPath('https://example.com/x')).toBe('https://example.com/x')
    expect(toAppPath(undefined)).toBeNull()
  })
})
