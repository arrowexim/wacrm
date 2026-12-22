import { createServerClient } from '@supabase/ssr'
import { NextResponse, type NextRequest } from 'next/server'
import { PROTECTED_PATHS, safeNextPath } from '@/lib/auth/safe-next'
import { BUYER_PATH, isAppHost } from '@/lib/store/domains'
import { isAiScraper } from '@/lib/site/ai-scrapers'

// Custom store domains: shop.example.com → the store at /c/<token>.
// Looked up with the service key (only the token is read) and cached.
const domainCache = new Map<string, { token: string | null; at: number }>()
async function storeTokenFor(host: string): Promise<string | null> {
  const hit = domainCache.get(host)
  // A domain that just got connected should open its store within a minute.
  if (hit && Date.now() - hit.at < (hit.token ? 5 * 60_000 : 60_000)) return hit.token
  let token: string | null = null
  try {
    const base = process.env.NEXT_PUBLIC_SUPABASE_URL
    const key = process.env.SUPABASE_SERVICE_ROLE_KEY
    if (base && key) {
      const h = { apikey: key, Authorization: `Bearer ${key}` }
      const d = await fetch(`${base}/rest/v1/store_domains?select=account_id&verified_at=not.is.null&domain=eq.${encodeURIComponent(host)}`, { headers: h, cache: 'no-store' }).then((r) => (r.ok ? r.json() : []))
      const account = (d as { account_id?: string }[])[0]?.account_id
      if (account) {
        const l = await fetch(`${base}/rest/v1/catalogue_links?select=token&enabled=eq.true&account_id=eq.${account}`, { headers: h, cache: 'no-store' }).then((r) => (r.ok ? r.json() : []))
        token = (l as { token?: string }[])[0]?.token ?? null
      }
    }
  } catch {
    token = null
  }
  if (domainCache.size > 2000) domainCache.clear()
  domainCache.set(host, { token, at: Date.now() })
  return token
}

// Old app addresses (REDIRECT_FROM_HOSTS) send page visits to the main
// address (NEXT_PUBLIC_SITE_URL). APIs, webhooks, sign-in, the phone app
// and the Claude connector keep working on the old address untouched.
const KEEP_ON_OLD_HOST = /^\/(api|_next|app|auth|login|signup|forgot-password|reset-password|\.well-known)(\/|$)/
function mainHostRedirect(request: NextRequest, host: string): NextResponse | null {
  const from = (process.env.REDIRECT_FROM_HOSTS ?? '').split(',').map((h) => h.trim().toLowerCase()).filter(Boolean)
  if (!from.includes(host)) return null
  if (request.method !== 'GET' && request.method !== 'HEAD') return null
  if (KEEP_ON_OLD_HOST.test(request.nextUrl.pathname)) return null
  let main: URL
  try {
    main = new URL(process.env.NEXT_PUBLIC_SITE_URL || '')
  } catch {
    return null
  }
  if (main.host.toLowerCase() === host) return null
  const to = new URL(request.nextUrl.pathname + request.nextUrl.search, main.origin)
  return NextResponse.redirect(to, 308)
}

export async function middleware(request: NextRequest) {
  const host = (request.headers.get('x-forwarded-host') ?? request.headers.get('host') ?? '').split(',')[0].trim().toLowerCase().replace(/:\d+$/, '')
  const moved = mainHostRedirect(request, host)
  if (moved) return moved
  if (host && !isAppHost(host)) {
    const path = request.nextUrl.pathname
    // Order forms, booking, referral and buyer-portal pages are served on
    // the business's own domain as they are. An unknown host falls through
    // to the app as before.
    const token = path.startsWith('/api/') || path.startsWith('/_next/') || BUYER_PATH.test(path) ? null : await storeTokenFor(host)
    // www.brand.com and brand.com are one store: when only one of them is
    // connected, the other sends visitors there.
    if (!token && !path.startsWith('/api/') && !path.startsWith('/_next/') && (request.method === 'GET' || request.method === 'HEAD')) {
      const twin = host.startsWith('www.') ? host.slice(4) : `www.${host}`
      if (twin.includes('.') && (await storeTokenFor(twin))) {
        return NextResponse.redirect(new URL(`https://${twin}${path}${request.nextUrl.search}`), 308)
      }
    }
    if (token) {
      if (path !== '/robots.txt' && isAiScraper(request.headers.get('user-agent'))) return new NextResponse('AI training crawlers are not allowed on this store.', { status: 403 })
      const url = request.nextUrl.clone()
      if (!path.startsWith(`/c/${token}`)) url.pathname = `/c/${token}${path === '/' ? '' : path}`
      const headers = new Headers(request.headers)
      headers.set('x-orchidra-domain', host)
      return NextResponse.rewrite(url, { request: { headers } })
    }
  }
  // Store pages on the app's own address (/c/<store>) refuse AI training crawlers too.
  if (/^\/c\/[^/]+/.test(request.nextUrl.pathname) && !/\/robots\.txt$/.test(request.nextUrl.pathname) && isAiScraper(request.headers.get('user-agent'))) {
    return new NextResponse('AI training crawlers are not allowed on this store.', { status: 403 })
  }
  let supabaseResponse = NextResponse.next({ request })

  const supabase = createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    {
      cookies: {
        getAll() {
          return request.cookies.getAll()
        },
        setAll(cookiesToSet) {
          cookiesToSet.forEach(({ name, value, options }) => request.cookies.set(name, value))
          supabaseResponse = NextResponse.next({ request })
          cookiesToSet.forEach(({ name, value, options }) =>
            supabaseResponse.cookies.set(name, value, options)
          )
        },
      },
    }
  )

  const { data: { user } } = await supabase.auth.getUser()

  // getUser() transparently refreshes an expired access token, which
  // ROTATES the refresh token and writes the new cookies onto
  // `supabaseResponse` via setAll() above. Any response we return in
  // place of `supabaseResponse` (every redirect / JSON branch below)
  // is a fresh object that does NOT carry those Set-Cookie headers, so
  // the rotated token never reaches the browser. The next request then
  // replays the old, now-consumed refresh token, the refresh fails, and
  // the session wedges — the user gets a broken reload after idling and
  // can only recover by manually clearing cookies (issue #288). Copy the
  // refreshed cookies onto whatever response we hand back to fix that.
  const withRefreshedCookies = <T extends NextResponse>(response: T): T => {
    supabaseResponse.cookies.getAll().forEach((cookie) => {
      response.cookies.set(cookie)
    })
    return response
  }

  // Auth pages - redirect to dashboard if already logged in.
  // Exception: when an invite token is in the query string we
  // send the already-signed-in user to /join/<token> instead so
  // they can accept the invitation in one click. Without this,
  // a forwarded invite link to someone who's already signed in
  // would silently drop them on /dashboard.
  if (user && (
    request.nextUrl.pathname === '/login' ||
    request.nextUrl.pathname === '/signup' ||
    request.nextUrl.pathname === '/forgot-password'
  )) {
    const url = request.nextUrl.clone()
    const inviteToken = request.nextUrl.searchParams.get('invite')
    if (
      inviteToken &&
      (request.nextUrl.pathname === '/login' ||
        request.nextUrl.pathname === '/signup')
    ) {
      url.pathname = `/join/${encodeURIComponent(inviteToken)}`
      url.search = ''
    } else if (request.nextUrl.pathname === '/login' && safeNextPath(request.nextUrl.searchParams.get('next'))) {
      // Already signed in: resume the Claude connector sign-in.
      const next = new URL(safeNextPath(request.nextUrl.searchParams.get('next'))!, 'http://x')
      url.pathname = next.pathname
      url.search = next.search
      return withRefreshedCookies(NextResponse.redirect(url))
    } else {
      // The Android app (user agent tag set in mobile/capacitor.config.json)
      // has its own home screen.
      url.pathname = (request.headers.get('user-agent') ?? '').includes('ArrowEximApp') ? '/app' : '/home'
      url.search = ''
    }
    return withRefreshedCookies(NextResponse.redirect(url))
  }

  // Protected pages - redirect to login if not authenticated
  // Every top-level route under src/app/(dashboard)/ belongs here —
  // middleware.test.ts reads that directory and fails on a missing one.
  if (!user && PROTECTED_PATHS.some(path => request.nextUrl.pathname.startsWith(path))) {
    const url = request.nextUrl.clone()
    // Remember the page they asked for, so signing in opens it.
    const wanted = safeNextPath(`${request.nextUrl.pathname}${request.nextUrl.search}`)
    url.pathname = '/login'
    url.search = ''
    if (wanted) url.searchParams.set('next', wanted)
    return withRefreshedCookies(NextResponse.redirect(url))
  }

  // API routes that need auth (not webhooks)
  if (!user && request.nextUrl.pathname.startsWith('/api/whatsapp/') &&
      !request.nextUrl.pathname.includes('/webhook')) {
    return withRefreshedCookies(
      NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
    )
  }

  return supabaseResponse
}

export const config = {
  matcher: [
    '/((?!_next/static|_next/image|favicon.ico|.*\\.(?:svg|png|jpg|jpeg|gif|webp)$).*)',
  ],
}
