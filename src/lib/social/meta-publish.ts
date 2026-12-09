// ============================================================
// Publish to a Facebook Page and its linked Instagram account
// through Meta's Graph API, with the Page access token.
//
//   Facebook: text, one photo, several photos, or one video.
//   Instagram: one photo, one Reel (video) or a carousel (2–10).
//              Instagram always needs a photo or video.
//
// Video posts on Instagram are processed by Meta first. When that
// takes longer than one call allows, we return { pending: container }
// and the cron finishes the job on its next run.
// ============================================================

const GRAPH = 'https://graph.facebook.com/v21.0'

export interface Media {
  url: string
  type: 'image' | 'video'
}

export interface NetworkResult {
  id?: string
  url?: string
  error?: string
  /** Instagram container still being processed by Meta. */
  pending?: string
}

type Fetch = typeof fetch

async function call<T>(
  path: string,
  token: string,
  opts: { method?: 'GET' | 'POST'; params?: Record<string, string>; f?: Fetch } = {},
): Promise<T> {
  const f = opts.f ?? fetch
  const method = opts.method ?? 'GET'
  const url = new URL(`${GRAPH}/${path.replace(/^\//, '')}`)
  let body: URLSearchParams | undefined
  if (method === 'GET') {
    for (const [k, v] of Object.entries(opts.params ?? {})) url.searchParams.set(k, v)
    url.searchParams.set('access_token', token)
  } else {
    body = new URLSearchParams({ ...(opts.params ?? {}), access_token: token })
  }
  const res = await f(url, { method, body, signal: AbortSignal.timeout(60_000) })
  const j = (await res.json().catch(() => ({}))) as T & { error?: { message?: string; error_user_msg?: string } }
  if (!res.ok || j.error) throw new Error(j.error?.error_user_msg || j.error?.message || `Meta returned ${res.status}`)
  return j
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms))

export async function publishFacebook(pageId: string, token: string, caption: string, media: Media[], f?: Fetch): Promise<NetworkResult> {
  try {
    const images = media.filter((m) => m.type === 'image')
    const video = media.find((m) => m.type === 'video')
    if (video) {
      const r = await call<{ id: string }>(`${pageId}/videos`, token, { method: 'POST', params: { file_url: video.url, description: caption }, f })
      return { id: r.id, url: `https://www.facebook.com/${r.id}` }
    }
    if (images.length === 1) {
      const r = await call<{ id: string; post_id?: string }>(`${pageId}/photos`, token, { method: 'POST', params: { url: images[0].url, caption }, f })
      const pid = r.post_id ?? r.id
      return { id: pid, url: `https://www.facebook.com/${pid}` }
    }
    if (images.length > 1) {
      const ids: string[] = []
      for (const img of images.slice(0, 10)) {
        const r = await call<{ id: string }>(`${pageId}/photos`, token, { method: 'POST', params: { url: img.url, published: 'false' }, f })
        ids.push(r.id)
      }
      const r = await call<{ id: string }>(`${pageId}/feed`, token, {
        method: 'POST',
        params: { message: caption, attached_media: JSON.stringify(ids.map((id) => ({ media_fbid: id }))) },
        f,
      })
      return { id: r.id, url: `https://www.facebook.com/${r.id}` }
    }
    const r = await call<{ id: string }>(`${pageId}/feed`, token, { method: 'POST', params: { message: caption }, f })
    return { id: r.id, url: `https://www.facebook.com/${r.id}` }
  } catch (err) {
    return { error: err instanceof Error ? err.message : 'Facebook post failed' }
  }
}

async function waitReady(container: string, token: string, f?: Fetch, tries = 10): Promise<'FINISHED' | 'ERROR' | 'WAIT'> {
  for (let i = 0; i < tries; i++) {
    const s = await call<{ status_code?: string }>(container, token, { params: { fields: 'status_code' }, f })
    if (s.status_code === 'FINISHED') return 'FINISHED'
    if (s.status_code === 'ERROR' || s.status_code === 'EXPIRED') return 'ERROR'
    if (i < tries - 1) await sleep(4000)
  }
  return 'WAIT'
}

async function finishInstagram(igId: string, token: string, container: string, f?: Fetch): Promise<NetworkResult> {
  const r = await call<{ id: string }>(`${igId}/media_publish`, token, { method: 'POST', params: { creation_id: container }, f })
  let url: string | undefined
  try {
    url = (await call<{ permalink?: string }>(r.id, token, { params: { fields: 'permalink' }, f })).permalink
  } catch {
    /* the link is a nice-to-have */
  }
  return { id: r.id, url }
}

export async function publishInstagram(igId: string, token: string, caption: string, media: Media[], f?: Fetch, waitTries = 10): Promise<NetworkResult> {
  try {
    if (!media.length) return { error: 'Instagram needs a photo or video' }
    let container: string
    if (media.length === 1) {
      const m = media[0]
      const params: Record<string, string> = m.type === 'video' ? { media_type: 'REELS', video_url: m.url, caption } : { image_url: m.url, caption }
      container = (await call<{ id: string }>(`${igId}/media`, token, { method: 'POST', params, f })).id
    } else {
      const children: string[] = []
      for (const m of media.slice(0, 10)) {
        const params: Record<string, string> =
          m.type === 'video' ? { media_type: 'VIDEO', video_url: m.url, is_carousel_item: 'true' } : { image_url: m.url, is_carousel_item: 'true' }
        children.push((await call<{ id: string }>(`${igId}/media`, token, { method: 'POST', params, f })).id)
      }
      if (media.some((m) => m.type === 'video')) {
        for (const c of children) if ((await waitReady(c, token, f, waitTries)) === 'ERROR') return { error: 'Meta could not process a video' }
      }
      container = (await call<{ id: string }>(`${igId}/media`, token, {
        method: 'POST',
        params: { media_type: 'CAROUSEL', children: children.join(','), caption },
        f,
      })).id
    }
    const state = await waitReady(container, token, f, media.some((m) => m.type === 'video') ? waitTries : 3)
    if (state === 'ERROR') return { error: 'Meta could not process this media (check size and format)' }
    if (state === 'WAIT') return { pending: container }
    return await finishInstagram(igId, token, container, f)
  } catch (err) {
    return { error: err instanceof Error ? err.message : 'Instagram post failed' }
  }
}

/** Continue an Instagram post whose video Meta was still processing. */
export async function resumeInstagram(igId: string, token: string, container: string, f?: Fetch): Promise<NetworkResult> {
  try {
    const state = await waitReady(container, token, f, 3)
    if (state === 'ERROR') return { error: 'Meta could not process this video' }
    if (state === 'WAIT') return { pending: container }
    return await finishInstagram(igId, token, container, f)
  } catch (err) {
    return { error: err instanceof Error ? err.message : 'Instagram post failed' }
  }
}

/** Reply privately (DM) to someone who commented. */
export async function privateReply(
  network: 'facebook' | 'instagram',
  ids: { pageId: string; igId: string | null },
  token: string,
  commentId: string,
  text: string,
  f?: Fetch,
): Promise<void> {
  if (network === 'facebook') {
    await call(`${commentId}/private_replies`, token, { method: 'POST', params: { message: text }, f })
  } else if (ids.igId) {
    await call(`${ids.igId}/messages`, token, {
      method: 'POST',
      params: { recipient: JSON.stringify({ comment_id: commentId }), message: JSON.stringify({ text }) },
      f,
    })
  }
}
