import { describe, expect, it, vi } from 'vitest'
import { fetchIndiamart, fetchTradeindia, istStamp, mapIndiamart, mapTradeindia, normalizePhone } from './feeds'

const res = (body: unknown, status = 200) =>
  new Response(typeof body === 'string' ? body : JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } })

describe('helpers', () => {
  it('formats IndiaMART times in IST', () => {
    expect(istStamp(new Date('2026-12-06T18:30:00Z'))).toBe('07-12-202600:00:00')
  })
  it('normalizes Indian and international numbers', () => {
    expect(normalizePhone('+91-98765 43210')).toBe('+919876543210')
    expect(normalizePhone('9876543210')).toBe('+919876543210')
    expect(normalizePhone('+1 (502) 885-0055')).toBe('+15028850055')
    expect(normalizePhone('12')).toBeNull()
  })
})

describe('IndiaMART', () => {
  const lead = {
    UNIQUE_QUERY_ID: '2934567890',
    QUERY_TYPE: 'W',
    QUERY_TIME: '2026-12-06 14:30:00',
    SENDER_NAME: 'Ravi Kumar',
    SENDER_MOBILE: '+91-9876543210',
    SENDER_EMAIL: 'ravi@x.com',
    SENDER_COMPANY: 'Ravi Salon',
    SENDER_CITY: 'Pune',
    SENDER_STATE: 'Maharashtra',
    SENDER_COUNTRY_ISO: 'IN',
    QUERY_PRODUCT_NAME: 'Remy Hair Extensions',
    QUERY_MESSAGE: 'Need wholesale price for 50 bundles',
  }
  it('maps an enquiry to a lead', () => {
    expect(mapIndiamart(lead)).toEqual({
      external_id: '2934567890',
      name: 'Ravi Kumar',
      phone: '+919876543210',
      email: 'ravi@x.com',
      company: 'Ravi Salon',
      country: 'India',
      interest: 'Remy Hair Extensions — Need wholesale price for 50 bundles',
      notes: 'Need wholesale price for 50 bundles\nFrom Pune, Maharashtra\nIndiaMART enquiry type W',
      received_at: '2026-12-06T09:00:00.000Z',
    })
    expect(mapIndiamart({ SENDER_NAME: 'x' })).toBeNull()
  })
  it('asks for a time window and reads the response', async () => {
    const f = vi.fn().mockResolvedValue(res({ CODE: 200, STATUS: 'SUCCESS', TOTAL_RECORDS: 1, RESPONSE: [lead] }))
    const out = await fetchIndiamart('KEY+/=', new Date('2026-12-01T00:00:00Z'), new Date('2026-12-02T00:00:00Z'), f)
    expect(out).toHaveLength(1)
    const url = String(f.mock.calls[0][0])
    expect(url).toContain('glusr_crm_key=KEY%2B%2F%3D')
    expect(url).toContain('start_time=01-12-202605%3A30%3A00')
  })
  it('treats 204 as no leads and explains errors', async () => {
    expect(await fetchIndiamart('k', new Date(), new Date(), vi.fn().mockResolvedValue(res({ CODE: 204 })))).toEqual([])
    await expect(fetchIndiamart('k', new Date(), new Date(), vi.fn().mockResolvedValue(res({ CODE: 401 })))).rejects.toThrow(/key/)
    await expect(fetchIndiamart('k', new Date(), new Date(), vi.fn().mockResolvedValue(res({ CODE: 429 })))).rejects.toMatchObject({ retryLater: true })
  })
})

describe('TradeIndia', () => {
  const row = {
    rfi_id: '777',
    sender_name: 'Amaka O',
    sender_mobile: '2348012345678',
    sender_email: 'a@x.ng',
    sender_co: 'Amaka Hair',
    sender_country: 'Nigeria',
    product_name: 'Raw Indian Hair',
    message: 'Please send catalogue',
    generated_date: '2026-12-05',
    generated_time: '10:00:00',
  }
  it('maps an inquiry to a lead', () => {
    expect(mapTradeindia(row)).toMatchObject({
      external_id: '777',
      name: 'Amaka O',
      phone: '+2348012345678',
      company: 'Amaka Hair',
      country: 'Nigeria',
      interest: 'Raw Indian Hair — Please send catalogue',
      received_at: '2026-12-05T04:30:00.000Z',
    })
  })
  it('asks for 100 per page and follows pages', async () => {
    const creds = { userId: 'u', profileId: 'p', key: 'k12345678' }
    const full = Array.from({ length: 100 }, (_, i) => ({ ...row, rfi_id: String(i) }))
    const f = vi.fn().mockResolvedValueOnce(res(full)).mockResolvedValueOnce(res([row]))
    const out = await fetchTradeindia(creds, new Date('2026-12-01T00:00:00Z'), new Date('2026-12-02T00:00:00Z'), f)
    expect(out).toHaveLength(101)
    expect(String(f.mock.calls[0][0])).toContain('from_date=2026-12-01&to_date=2026-12-02&limit=100&page_no=1')
    expect(String(f.mock.calls[1][0])).toContain('page_no=2')
  })
  it('treats TradeIndia maintenance as try-again-later', async () => {
    const creds = { userId: 'u', profileId: 'p', key: 'k12345678' }
    const body = { success: false, message: 'Sorry! Our service is currently undergoing maintenance.' }
    await expect(fetchTradeindia(creds, new Date(), new Date(), vi.fn().mockResolvedValue(res(body, 403)))).rejects.toMatchObject({ retryLater: true })
  })
  it('reads arrays, wrapped lists and empty answers', async () => {
    const creds = { userId: 'u', profileId: 'p', key: 'k12345678' }
    const a = await fetchTradeindia(creds, new Date('2026-12-01T00:00:00Z'), new Date('2026-12-02T00:00:00Z'), vi.fn().mockResolvedValue(res([row])))
    expect(a).toHaveLength(1)
    expect(await fetchTradeindia(creds, new Date(), new Date(), vi.fn().mockResolvedValue(res({ data: [row] })))).toHaveLength(1)
    expect(await fetchTradeindia(creds, new Date(), new Date(), vi.fn().mockResolvedValue(res('')))).toEqual([])
    await expect(fetchTradeindia(creds, new Date(), new Date(), vi.fn().mockResolvedValue(res('Invalid key')))).rejects.toThrow(/did not accept/)
  })
})
