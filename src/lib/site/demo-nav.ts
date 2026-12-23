// Links inside a theme demo: turns a store address ("/products/linen-shirt-1a2b3c4d")
// into the page to show, so a demo can be browsed like the real store.
import type { BlogPost, StorePage } from './content'
import type { StoreData, StoreProduct } from './data'
import { findProduct } from './product-url'
import type { TemplateId } from './schema'

export interface DemoView {
  template: TemplateId
  collection: string
  product?: StoreProduct
  page?: StorePage
  post?: BlogPost
  query?: string
}

const sample = (handle: string, title: string, body: string): StorePage => ({ id: `demo_${handle}`, handle, title, body, seo_title: title, seo_description: '', visible: true, updated_at: '2026-01-01T00:00:00.000Z' })

/** Pages a real store fills from its own settings; the demo explains what will be there. */
const SAMPLE_PAGES: Record<string, StorePage> = {
  shipping: sample('shipping', 'Shipping & delivery', 'On your store this page is written from your own shipping settings: when orders are sent, your rates and delivery times, and the ways to pay.\n\nYou can also write your own version in Online store, Content.'),
  account: sample('account', 'Your account', 'On your store, buyers sign in here with a code sent to their email. They see their orders, follow a parcel, keep their address and find their saved items.\n\nTurn it on in Settings, Customer accounts.'),
  wholesale: sample('wholesale', 'Wholesale', 'On your store, trade buyers apply here. You approve them, choose their price, and they can ask for quotes, samples and private-label packing.\n\nTurn it on in Settings, Customer accounts.'),
}

export function demoView(data: StoreData, path: string): DemoView {
  const [p, qs] = (path || '/').split('#')[0].split('?')
  const parts = p.split('/').filter(Boolean)
  const base: DemoView = { template: 'home', collection: 'all' }
  switch (parts[0]) {
    case 'collections': {
      const handle = decodeURIComponent(parts[1] ?? 'all')
      return { ...base, template: 'collection', collection: data.collections.some((c) => c.handle === handle) ? handle : 'all' }
    }
    case 'products': {
      const product = findProduct(data.products, parts[1] ?? '') ?? data.products[0]
      return product ? { ...base, template: 'product', product } : { ...base, template: 'collection' }
    }
    case 'saved':
      return { ...base, template: 'collection', collection: 'saved' }
    case 'search':
      return { ...base, template: 'collection', query: new URLSearchParams(qs ?? '').get('q') ?? '' }
    case 'blogs': {
      const post = parts[2] ? data.content.posts.find((x) => x.handle === decodeURIComponent(parts[2])) : undefined
      return post ? { ...base, template: 'article', post } : { ...base, template: 'blog' }
    }
    case 'pages': {
      if (parts[1] === 'about' || parts[1] === 'contact') return { ...base, template: parts[1] }
      const page = data.content.pages.find((x) => x.handle === parts[1]) ?? SAMPLE_PAGES[parts[1]]
      return page ? { ...base, template: 'page', page } : base
    }
    case 'account':
    case 'wholesale':
      return { ...base, template: 'page', page: SAMPLE_PAGES[parts[0]] }
    default:
      return base
  }
}

/** The address behind each choice in the demo's Page menu. */
export function demoPath(data: StoreData, template: TemplateId, slug: (p: StoreProduct) => string): string {
  if (template === 'product') return data.products[0] ? `/products/${slug(data.products[0])}` : '/collections/all'
  if (template === 'collection') return '/collections/all'
  if (template === 'about' || template === 'contact') return `/pages/${template}`
  if (template === 'blog') return '/blogs/news'
  if (template === 'article') return data.content.posts[0] ? `/blogs/news/${data.content.posts[0].handle}` : '/blogs/news'
  return '/'
}
