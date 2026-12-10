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

describe('Threads', async () => {
  const { publishThreads, threadsText, makeState, readState } = await import('./threads')
  it('keeps Threads text within 500 characters', () => {
    const long = `${'Raw Indian hair, factory direct. '.repeat(14)}\n#rawhair #hairextensions #wholesale`
    const t = threadsText(long)
    expect(t.length).toBeLessThanOrEqual(500)
    expect(threadsText('short #tag')).toBe('short #tag')
  })
  it('signs and checks the sign-in state', () => {
    process.env.ENCRYPTION_KEY ||= 'test-key-for-threads-state-1234567890'
    const id = '11111111-2222-3333-4444-555555555555'
    const s = makeState(id, 1_000)
    expect(readState(s, 2_000)).toBe(id)
    expect(readState(s, 1_000 + 16 * 60_000)).toBeNull()
    expect(readState(s.replace(/.$/, s.endsWith('a') ? 'b' : 'a'), 2_000)).toBeNull()
  })
  it('creates and publishes a Threads text post', async () => {
    const f = vi.fn(async (url: URL) => {
      const u = String(url)
      if (u.includes('/u1/threads_publish')) return ok({ id: 't9' })
      if (u.includes('/u1/threads')) return ok({ id: 'c1' })
      if (u.includes('/c1')) return ok({ status: 'FINISHED' })
      return ok({ permalink: 'https://www.threads.net/@a/post/x' })
    })
    const r = await publishThreads('u1', 'tok', 'Hello Threads', [], f as never)
    expect(r).toEqual({ id: 't9', url: 'https://www.threads.net/@a/post/x' })
    const [, init] = f.mock.calls[0] as unknown as [URL, RequestInit]
    expect(String(init.body)).toContain('media_type=TEXT')
  })
})

describe('LinkedIn', async () => {
  const { linkedinText, makeLinkedinState, readLinkedinState, publishLinkedin } = await import('./linkedin')
  it('escapes reserved characters and keeps hashtags', () => {
    expect(linkedinText('Hair (raw) #rawhair @us')).toBe('Hair \\(raw\\) {hashtag|\\#|rawhair} \\@us')
  })
  it('signs the sign-in state', () => {
    process.env.ENCRYPTION_KEY ||= 'test-key-for-threads-state-1234567890'
    const id = '11111111-2222-3333-4444-555555555555'
    expect(readLinkedinState(makeLinkedinState(id, true, 1_000), 2_000)).toEqual({ accountId: id, org: true })
  })
  it('posts text and reads the post id from the header', async () => {
    const f = vi.fn(async () => ({ ok: true, status: 201, text: async () => '', headers: new Headers({ 'x-restli-id': 'urn:li:share:9' }) }) as unknown as Response)
    const r = await publishLinkedin('urn:li:person:a', 'tok', 'Hello', [], f as never)
    expect(r).toEqual({ id: 'urn:li:share:9', url: 'https://www.linkedin.com/feed/update/urn:li:share:9/' })
  })
})

describe('Pinterest', async () => {
  const { pinText, publishPinterest } = await import('./pinterest')
  it('takes the title from the first line and the link from the caption', () => {
    const t = pinText('Raw hair #wholesale\nDetails here https://arrowexim.com/x more', 'https://d.com')
    expect(t.title).toBe('Raw hair')
    expect(t.link).toBe('https://arrowexim.com/x')
    expect(pinText('No link', 'https://d.com').link).toBe('https://d.com')
  })
  it('needs a photo and creates a pin', async () => {
    expect((await publishPinterest('t', 'b', 'x', [])).error).toMatch(/photo/)
    const f = vi.fn(async () => ({ ok: true, status: 201, json: async () => ({ id: '99' }) }) as unknown as Response)
    const r = await publishPinterest('t', 'b', 'Hi', [{ url: 'https://a.jpg', type: 'image' }], null, f as never)
    expect(r).toEqual({ id: '99', url: 'https://www.pinterest.com/pin/99/' })
  })
})

describe('Google Business and shared apps', async () => {
  const { googlePostText } = await import('./google-business')
  const { sharedApp, appFor } = await import('./platform-apps')
  it('drops phone numbers and hashtags from Google posts', () => {
    expect(googlePostText('Call +91 98841 11108 today #hair #wholesale\nhttps://a.com')).toBe('Call today\nhttps://a.com')
  })
  it('uses the shared app unless the business saved its own', () => {
    delete process.env.LINKEDIN_CLIENT_ID
    expect(sharedApp('linkedin')).toBeNull()
    process.env.LINKEDIN_CLIENT_ID = 'abc'
    process.env.LINKEDIN_CLIENT_SECRET = 'sec'
    expect(appFor('linkedin', null, null)).toEqual({ id: 'abc', secret: 'sec', shared: true })
  })
})

describe('TikTok', async () => {
  process.env.ENCRYPTION_KEY ||= 'test-key-0123456789abcdef0123456789abcdef'
  const t = await import('./tiktok')
  it('signs state and photo links', () => {
    const id = '11111111-2222-3333-4444-555555555555'
    expect(t.readTiktokState(t.makeTiktokState(id))).toBe(id)
    expect(t.readTiktokState(t.makeTiktokState(id, 0))).toBeNull()
    const link = t.tiktokMediaUrl('https://x.supabase.co/a.jpg')
    const token = link.split('/m/')[1]
    expect(link.endsWith('.jpg')).toBe(true)
    expect(t.readTiktokMediaToken(token)).toBe('https://x.supabase.co/a.jpg')
    expect(t.readTiktokMediaToken(token.replace(/^./, 'Z'))).toBeNull()
  })
  it('splits big files into chunks and picks an allowed audience', () => {
    expect(t.tiktokChunks(3_000_000)).toEqual({ chunkSize: 3_000_000, count: 1 })
    expect(t.tiktokChunks(100 * 1024 * 1024)).toEqual({ chunkSize: 10 * 1024 * 1024, count: 10 })
    expect(t.pickPrivacy(null, ['SELF_ONLY', 'PUBLIC_TO_EVERYONE'])).toBe('PUBLIC_TO_EVERYONE')
    expect(t.pickPrivacy('PUBLIC_TO_EVERYONE', ['SELF_ONLY'])).toBe('SELF_ONLY')
    expect(t.pickPrivacy('FOLLOWER_OF_CREATOR', ['FOLLOWER_OF_CREATOR', 'SELF_ONLY'])).toBe('FOLLOWER_OF_CREATOR')
  })
  it('sends photos to the inbox through the CRM link', async () => {
    const f = vi.fn().mockResolvedValue(ok({ data: { publish_id: 'p_1' }, error: { code: 'ok' } }))
    const r = await t.publishTiktok('tok', 'Raw hair #hair\nmore', [{ url: 'https://a/1.jpg', type: 'image' }], { mode: 'inbox', mediaUrl: (u) => `wrapped:${u}` }, f as unknown as typeof fetch)
    expect(r).toEqual({ pending: 'p_1' })
    const body = JSON.parse(f.mock.calls[0][1].body)
    expect(f.mock.calls[0][0]).toContain('/post/publish/content/init/')
    expect(body.post_mode).toBe('MEDIA_UPLOAD')
    expect(body.post_info.title).toBe('Raw hair')
    expect(body.source_info.photo_images).toEqual(['wrapped:https://a/1.jpg'])
  })
  it('uploads a video directly with an allowed audience', async () => {
    const f = vi.fn()
      .mockResolvedValueOnce(ok({ data: { privacy_level_options: ['SELF_ONLY'] }, error: { code: 'ok' } }))
      .mockResolvedValueOnce({ ok: true, status: 200, arrayBuffer: async () => new Uint8Array(10).buffer } as Response)
      .mockResolvedValueOnce(ok({ data: { publish_id: 'v_1', upload_url: 'https://up/x' }, error: { code: 'ok' } }))
      .mockResolvedValueOnce({ ok: true, status: 201 } as Response)
    const r = await t.publishTiktok('tok', 'Hi', [{ url: 'https://a/v.mp4', type: 'video' }], { mode: 'direct', privacy: 'SELF_ONLY', allowComment: true }, f as unknown as typeof fetch)
    expect(r).toEqual({ pending: 'v_1' })
    const init = JSON.parse(f.mock.calls[2][1].body)
    expect(init.post_info.privacy_level).toBe('SELF_ONLY')
    expect(init.post_info).toMatchObject({ disable_comment: false, disable_duet: true, disable_stitch: true, brand_content_toggle: false })
    expect(init.source_info).toEqual({ source: 'FILE_UPLOAD', video_size: 10, chunk_size: 10, total_chunk_count: 1 })
    expect(f.mock.calls[3][1].headers['Content-Range']).toBe('bytes 0-9/10')
  })
  it('reads post status and explains common errors', async () => {
    const done = vi.fn().mockResolvedValue(ok({ data: { status: 'PUBLISH_COMPLETE', publicaly_available_post_id: [7123] }, error: { code: 'ok' } }))
    expect(await t.resumeTiktok('tok', 'p', done as unknown as typeof fetch)).toEqual({ id: '7123', url: 'https://www.tiktok.com/video/7123' })
    const wait = vi.fn().mockResolvedValue(ok({ data: { status: 'PROCESSING_DOWNLOAD' }, error: { code: 'ok' } }))
    expect(await t.resumeTiktok('tok', 'p', wait as unknown as typeof fetch)).toEqual({ pending: 'p' })
    const bad = vi.fn().mockResolvedValue({ ok: false, status: 403, json: async () => ({ error: { code: 'unaudited_client_can_only_post_to_private_accounts' } }) } as Response)
    const r = await t.publishTiktok('tok', 'x', [{ url: 'https://a/1.jpg', type: 'image' }], { mode: 'direct' }, bad as unknown as typeof fetch)
    expect(r.error).toMatch(/private TikTok account/)
  })
  it('checks the choices TikTok requires for direct posts', async () => {
    expect(t.tiktokChoiceProblems({ mode: 'inbox' })).toEqual([])
    expect(t.tiktokChoiceProblems({ mode: 'direct' })).toEqual(['Choose who can see the TikTok post'])
    expect(t.tiktokChoiceProblems({ mode: 'direct', privacy: 'PUBLIC_TO_EVERYONE', commercial: true })).toEqual([
      'You need to indicate if your content promotes yourself, a third party, or both.',
    ])
    expect(t.tiktokChoiceProblems({ mode: 'direct', privacy: 'SELF_ONLY', commercial: true, brand_content: true })).toContain('Branded content visibility cannot be set to private.')
    expect(t.cleanTiktokChoice({ mode: 'direct', privacy: 'NOPE', brand_content: true })).toEqual({
      mode: 'direct', allow_comment: false, allow_duet: false, allow_stitch: false, commercial: false, brand_organic: false, brand_content: false,
    })
    const { tiktokOptions } = await import('./service')
    expect(tiktokOptions({ source: 'auto', options: { tiktok: { mode: 'direct', privacy: 'PUBLIC_TO_EVERYONE' } } }, 'direct').mode).toBe('inbox')
    expect(tiktokOptions({ source: 'manual', options: { tiktok: { mode: 'direct' } } }, 'direct').mode).toBe('inbox')
    expect(tiktokOptions({ source: 'manual', options: { tiktok: { mode: 'direct', privacy: 'FOLLOWER_OF_CREATOR', allow_comment: true } } }, 'inbox')).toMatchObject({ mode: 'direct', privacy: 'FOLLOWER_OF_CREATOR', allowComment: true })
  })
})

describe('YouTube', async () => {
  process.env.ENCRYPTION_KEY ||= 'test-key-0123456789abcdef0123456789abcdef'
  const y = await import('./youtube')
  it('signs state and builds title, description and tags', () => {
    const id = '11111111-2222-3333-4444-555555555555'
    expect(y.readYoutubeState(y.makeYoutubeState(id))).toBe(id)
    expect(y.readYoutubeState(y.makeYoutubeState(id, 0))).toBeNull()
    const m = y.youtubeMeta('Raw <wavy> hair #rawhair\nMore text #indianhair #rawhair')
    expect(m.title).toBe('Raw wavy hair')
    expect(m.description).not.toMatch(/[<>]/)
    expect(m.tags).toEqual(['rawhair', 'indianhair'])
    expect(y.youtubeMeta('x', 'My title').title).toBe('My title')
    expect(y.cleanYoutubeChoice({ privacy: 'public', made_for_kids: false, title: ' T ' })).toEqual({ privacy: 'public', made_for_kids: false, title: 'T' })
    expect(y.cleanYoutubeChoice({ privacy: 'everyone' })).toEqual({})
  })
  it('uploads a video with a resumable upload', async () => {
    const f = vi.fn()
      .mockResolvedValueOnce({ ok: true, status: 200, arrayBuffer: async () => new Uint8Array(8).buffer } as Response)
      .mockResolvedValueOnce({ ok: true, status: 200, headers: new Headers({ location: 'https://up/session' }), json: async () => ({}) } as unknown as Response)
      .mockResolvedValueOnce(ok({ id: 'abc123' }))
    const r = await y.publishYoutube('tok', 'Hi #hair', [{ url: 'https://a/v.mp4', type: 'video' }], { privacy: 'unlisted', madeForKids: false }, f as unknown as typeof fetch)
    expect(r).toEqual({ id: 'abc123', url: 'https://youtu.be/abc123' })
    const meta = JSON.parse(f.mock.calls[1][1].body)
    expect(meta.status).toMatchObject({ privacyStatus: 'unlisted', selfDeclaredMadeForKids: false })
    expect(meta.snippet.tags).toEqual(['hair'])
    expect(f.mock.calls[2][0]).toBe('https://up/session')
    expect(await y.publishYoutube('tok', 'x', [{ url: 'https://a/1.jpg', type: 'image' }], { privacy: 'public', madeForKids: false })).toEqual({ error: 'YouTube needs a video' })
  })
})

describe('Google Business management', async () => {
  const g = await import('./google-business')
  it('only accepts reviews of the connected location', () => {
    expect(g.reviewBelongs('accounts/1/locations/2/reviews/abc', 'accounts/1', 'locations/2')).toBe(true)
    expect(g.reviewBelongs('accounts/9/locations/2/reviews/abc', 'accounts/1', 'locations/2')).toBe(false)
    expect(g.reviewBelongs('accounts/1/locations/2/reviews/a?x=1', 'accounts/1', 'locations/2')).toBe(false)
  })
  it('reads reviews and sums performance', async () => {
    const f = vi.fn().mockResolvedValueOnce(ok({ averageRating: 4.5, totalReviewCount: 2, reviews: [{ name: 'accounts/1/locations/2/reviews/r', reviewer: { displayName: 'Ann' }, starRating: 'FOUR', comment: 'Good', createTime: '2026-12-01T00:00:00Z' }] }))
    const r = await g.gbpReviews('t', 'accounts/1', 'locations/2', null, f as unknown as typeof fetch)
    expect(r.reviews[0]).toMatchObject({ reviewer: 'Ann', stars: 4, reply: null })
    expect(f.mock.calls[0][0]).toContain('/v4/accounts/1/locations/2/reviews?')
    const p = vi.fn().mockResolvedValueOnce(ok({ multiDailyMetricTimeSeries: [{ dailyMetricTimeSeries: [
      { dailyMetric: 'BUSINESS_IMPRESSIONS_MOBILE_SEARCH', timeSeries: { datedValues: [{ date: { year: 2026, month: 12, day: 1 }, value: '5' }] } },
      { dailyMetric: 'BUSINESS_IMPRESSIONS_MOBILE_MAPS', timeSeries: { datedValues: [{ date: { year: 2026, month: 12, day: 1 }, value: '2' }] } },
      { dailyMetric: 'CALL_CLICKS', timeSeries: { datedValues: [{ date: { year: 2026, month: 12, day: 1 } }] } },
    ] }] }))
    const s = await g.gbpPerformance('t', 'locations/2', 7, new Date('2026-12-10T00:00:00Z'), p as unknown as typeof fetch)
    expect(s.totals).toMatchObject({ views_search: 5, views_maps: 2, calls: 0 })
    expect(s.daily).toEqual([{ day: '2026-12-01', views: 7 }])
  })
  it('updates only the fields given', async () => {
    const f = vi.fn().mockResolvedValue(ok({}))
    await g.gbpUpdateInfo('t', 'locations/2', { website: 'https://arrowexim.com', hours: [{ day: 'MONDAY', open: '09:00', close: '18:00' }] }, f as unknown as typeof fetch)
    expect(f.mock.calls[0][0]).toContain('updateMask=websiteUri,regularHours')
    expect(JSON.parse(f.mock.calls[0][1].body).regularHours.periods[0]).toEqual({ openDay: 'MONDAY', closeDay: 'MONDAY', openTime: { hours: 9, minutes: 0 }, closeTime: { hours: 18, minutes: 0 } })
  })
})
