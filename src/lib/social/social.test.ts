import { describe, expect, it, vi } from 'vitest'
import { publishFacebook, publishInstagram } from './meta-publish'
import { cleanMedia, isBuyingComment, localNow, postProblems } from './service'

const ok = (body: unknown) => ({ ok: true, status: 200, json: async () => body }) as Response

describe('social service', () => {
  it('flags what a post is missing', () => {
    expect(postProblems('hi', [], ['instagram'])).toContain('Instagram needs a photo or video')
    expect(postProblems('', [], [])).toEqual(['Pick at least one network', 'Write something or add a photo'])
    expect(postProblems('x', [{ url: 'https://a/b.jpg', type: 'image' }], ['facebook', 'instagram'])).toEqual([])
  })
  it('keeps only https media, max 10', () => {
    const m = cleanMedia([{ url: 'http://x' }, { url: 'https://a.jpg', type: 'video' }, ...Array(12).fill({ url: 'https://b.jpg' })])
    expect(m[0]).toEqual({ url: 'https://a.jpg', type: 'video' })
    expect(m).toHaveLength(10)
  })
  it('spots buying comments', () => {
    expect(isBuyingComment('Price for 20 inch?')).toBe(true)
    expect(isBuyingComment('wholesale please')).toBe(true)
    expect(isBuyingComment('so pretty 😍')).toBe(false)
  })
  it('reads local time in a zone', () => {
    const r = localNow('Asia/Kolkata', new Date('2026-12-09T12:30:00Z'))
    expect(r).toEqual({ date: '2026-12-09', minutes: 18 * 60 })
  })
})

describe('Meta publishing', () => {
  it('posts one photo to a Facebook Page', async () => {
    const f = vi.fn(async () => ok({ id: 'ph1', post_id: 'pg_1' }))
    const r = await publishFacebook('pg', 'tok', 'Hello', [{ url: 'https://a.jpg', type: 'image' }], f as never)
    expect(r).toEqual({ id: 'pg_1', url: 'https://www.facebook.com/pg_1' })
    const [url, init] = f.mock.calls[0] as unknown as [URL, RequestInit]
    expect(String(url)).toContain('/pg/photos')
    expect(String(init.body)).toContain('caption=Hello')
  })
  it('creates, waits for and publishes an Instagram photo', async () => {
    const f = vi.fn(async (url: URL) => {
      const u = String(url)
      if (u.includes('/ig/media_publish')) return ok({ id: 'm1' })
      if (u.includes('/ig/media')) return ok({ id: 'c1' })
      if (u.includes('/c1')) return ok({ status_code: 'FINISHED' })
      return ok({ permalink: 'https://instagram.com/p/x' })
    })
    const r = await publishInstagram('ig', 'tok', 'Hi', [{ url: 'https://a.jpg', type: 'image' }], f as never)
    expect(r).toEqual({ id: 'm1', url: 'https://instagram.com/p/x' })
  })
  it('reports a Meta error instead of throwing', async () => {
    const f = vi.fn(async () => ({ ok: false, status: 400, json: async () => ({ error: { message: 'Missing permission' } }) }) as Response)
    const r = await publishFacebook('pg', 'tok', 'x', [], f as never)
    expect(r.error).toBe('Missing permission')
  })
  it('needs media for Instagram', async () => {
    expect((await publishInstagram('ig', 't', 'x', [])).error).toMatch(/needs a photo/)
  })
})
