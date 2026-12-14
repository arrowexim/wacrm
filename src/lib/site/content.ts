// ============================================================
// Store content that belongs to the store, not to a theme: your own
// pages, blog posts, navigation menus, preferences (SEO, password,
// analytics) and app embeds. Kept in catalogue_links.store_content
// (migration 103), so publishing another theme keeps it all.
// ============================================================

import { cleanLink, newId } from './doc'
import { cleanSeo, defaultSeo, type SeoGeo } from './seo'
import { cleanUrl } from './config'
import { cleanMarkets, defaultMarkets, type Markets } from './markets'

export interface StorePage {
  id: string
  handle: string
  title: string
  body: string
  seo_title: string
  seo_description: string
  visible: boolean
  updated_at: string
}
export interface BlogPost {
  id: string
  handle: string
  title: string
  image: string
  excerpt: string
  body: string
  author: string
  tags: string[]
  published: boolean
  published_at: string
  seo_title: string
  seo_description: string
}
export interface MenuItem {
  label: string
  link: string
}
export interface Prefs {
  title: string
  description: string
  share_image: string
  password_on: boolean
  /** Server-only: sha256 of the store password. Never sent to the browser. */
  password_hash: string
  password_message: string
  ga4: string
  meta_pixel: string
  google_verify: string
}
export interface Embeds {
  whatsapp: { on: boolean; position: 'Right' | 'Left'; label: string; message: string }
}
export interface StoreContent {
  pages: StorePage[]
  posts: BlogPost[]
  menus: { main: MenuItem[]; footer: MenuItem[] }
  prefs: Prefs
  embeds: Embeds
  /** SEO & GEO: search engines, AI search and business location. */
  seo: SeoGeo
  /** Other languages and currencies. */
  markets: Markets
}

export const MAX_PAGES = 50
export const MAX_POSTS = 200
export const MAX_MENU = 20
/** Built-in page addresses a custom page can't take. */
export const RESERVED_HANDLES = ['about', 'contact']

const str = (v: unknown, max: number) => (typeof v === 'string' ? v.replace(/\u0000/g, '').trim().slice(0, max) : '')
const ID = /^[a-z]_[a-z0-9]{1,16}$/

export function slugify(s: string): string {
  return s
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 60)
}

function uniqueHandle(wanted: string, taken: Set<string>, fallback: string): string {
  let base = slugify(wanted) || fallback
  if (RESERVED_HANDLES.includes(base)) base = `${base}-page`
  let h = base
  for (let i = 2; taken.has(h); i++) h = `${base}-${i}`.slice(0, 64)
  taken.add(h)
  return h
}

const isoOr = (v: unknown, d: string) => (typeof v === 'string' && !Number.isNaN(Date.parse(v)) ? new Date(v).toISOString() : d)

export function defaultContent(): StoreContent {
  return {
    pages: [],
    posts: [],
    menus: {
      main: [
        { label: 'Home', link: '/' },
        { label: 'Shop all', link: '/collections/all' },
        { label: 'About us', link: '/pages/about' },
        { label: 'Contact', link: '/pages/contact' },
      ],
      footer: [
        { label: 'Shop all', link: '/collections/all' },
        { label: 'About us', link: '/pages/about' },
        { label: 'Contact', link: '/pages/contact' },
      ],
    },
    prefs: { title: '', description: '', share_image: '', password_on: false, password_hash: '', password_message: 'Opening soon.', ga4: '', meta_pixel: '', google_verify: '' },
    embeds: { whatsapp: { on: true, position: 'Right', label: 'Chat with us', message: 'Hi! I have a question.' } },
    markets: defaultMarkets(),
    seo: defaultSeo(),
  }
}

function cleanMenu(raw: unknown): MenuItem[] {
  const out: MenuItem[] = []
  for (const m of Array.isArray(raw) ? (raw as Record<string, unknown>[]) : []) {
    const label = str(m?.label, 40)
    const link = cleanLink(m?.link)
    if (label && link) out.push({ label, link })
    if (out.length >= MAX_MENU) break
  }
  return out
}

/** Clean everything. `keepHash` carries the stored password hash forward. */
export function cleanContent(input: unknown, keepHash = ''): StoreContent {
  const b = (input && typeof input === 'object' ? input : {}) as Record<string, unknown>
  const d = defaultContent()
  const now = new Date().toISOString()

  const pageHandles = new Set<string>()
  const pages: StorePage[] = []
  for (const p of Array.isArray(b.pages) ? (b.pages as Record<string, unknown>[]) : []) {
    const title = str(p?.title, 120)
    if (!title) continue
    pages.push({
      id: typeof p.id === 'string' && ID.test(p.id) ? p.id : newId('p'),
      handle: uniqueHandle(str(p.handle, 64) || title, pageHandles, 'page'),
      title,
      body: str(p.body, 20000),
      seo_title: str(p.seo_title, 70),
      seo_description: str(p.seo_description, 320),
      visible: p.visible !== false,
      updated_at: isoOr(p.updated_at, now),
    })
    if (pages.length >= MAX_PAGES) break
  }

  const postHandles = new Set<string>()
  const posts: BlogPost[] = []
  for (const p of Array.isArray(b.posts) ? (b.posts as Record<string, unknown>[]) : []) {
    const title = str(p?.title, 160)
    if (!title) continue
    posts.push({
      id: typeof p.id === 'string' && ID.test(p.id) ? p.id : newId('a'),
      handle: uniqueHandle(str(p.handle, 64) || title, postHandles, 'post'),
      title,
      image: cleanUrl(p.image),
      excerpt: str(p.excerpt, 400),
      body: str(p.body, 40000),
      author: str(p.author, 80),
      tags: Array.isArray(p.tags) ? [...new Set((p.tags as unknown[]).map((t) => str(t, 30)).filter(Boolean))].slice(0, 10) : [],
      published: p.published === true,
      published_at: isoOr(p.published_at, now),
      seo_title: str(p.seo_title, 70),
      seo_description: str(p.seo_description, 320),
    })
    if (posts.length >= MAX_POSTS) break
  }
  posts.sort((x, y) => y.published_at.localeCompare(x.published_at))

  const m = (b.menus && typeof b.menus === 'object' ? b.menus : {}) as Record<string, unknown>
  const pr = (b.prefs && typeof b.prefs === 'object' ? b.prefs : {}) as Record<string, unknown>
  const e = (b.embeds && typeof b.embeds === 'object' ? b.embeds : {}) as Record<string, unknown>
  const wa = (e.whatsapp && typeof e.whatsapp === 'object' ? e.whatsapp : {}) as Record<string, unknown>
  const ga4 = str(pr.ga4, 20).toUpperCase()
  const pixel = str(pr.meta_pixel, 20)
  const verify = str(pr.google_verify, 100)
  const share = cleanUrl(pr.share_image)

  return {
    pages,
    posts,
    menus: { main: 'main' in m ? cleanMenu(m.main) : d.menus.main, footer: 'footer' in m ? cleanMenu(m.footer) : d.menus.footer },
    prefs: {
      title: str(pr.title, 70),
      description: str(pr.description, 320),
      share_image: share.startsWith('https://') ? share : '',
      password_on: pr.password_on === true && !!keepHash,
      password_hash: keepHash,
      password_message: str(pr.password_message, 200) || d.prefs.password_message,
      ga4: /^G-[A-Z0-9]{4,15}$/.test(ga4) ? ga4 : '',
      meta_pixel: /^\d{8,20}$/.test(pixel) ? pixel : '',
      google_verify: /^[A-Za-z0-9_-]{10,100}$/.test(verify) ? verify : '',
    },
    embeds: {
      whatsapp: {
        on: typeof wa.on === 'boolean' ? wa.on : d.embeds.whatsapp.on,
        position: wa.position === 'Left' ? 'Left' : 'Right',
        label: typeof wa.label === 'string' ? str(wa.label, 40) : d.embeds.whatsapp.label,
        message: str(wa.message, 200) || d.embeds.whatsapp.message,
      },
    },
    markets: cleanMarkets(b.markets),
    seo: cleanSeo(b.seo),
  }
}

/** What the browser may see: everything but the password hash. */
export function publicContent(c: StoreContent): StoreContent & { prefs: Prefs & { password_set: boolean } } {
  return { ...c, prefs: { ...c.prefs, password_hash: '', password_set: !!c.prefs.password_hash } }
}

/** Items a visitor can open: visible pages, published posts. */
export function liveContent(c: StoreContent): StoreContent {
  return { ...c, pages: c.pages.filter((p) => p.visible), posts: c.posts.filter((p) => p.published && p.published_at <= new Date().toISOString()) }
}

export const newPage = (title = 'New page'): StorePage => ({ id: newId('p'), handle: '', title, body: '', seo_title: '', seo_description: '', visible: true, updated_at: new Date().toISOString() })
export const newPost = (title = 'New blog post'): BlogPost => ({ id: newId('a'), handle: '', title, image: '', excerpt: '', body: '', author: '', tags: [], published: false, published_at: new Date().toISOString(), seo_title: '', seo_description: '' })
