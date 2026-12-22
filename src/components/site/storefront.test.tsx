import { describe, expect, it } from 'vitest'
import { renderToStaticMarkup } from 'react-dom/server'
import { Storefront } from './storefront'
import { defaultDoc, makeSection } from '@/lib/site/doc'
import { GUIDE_COPY } from '@/lib/site/premium-layouts'
import type { StoreData } from '@/lib/site/data'
import { TEMPLATE_IDS } from '@/lib/site/schema'
import { cleanContent } from '@/lib/site/content'

const data = (doc = defaultDoc({ title: 'ARROW EXIM' })): StoreData => ({
  title: 'ARROW EXIM',
  whatsapp: '919884111108',
  doc,
  priceRows: [{ code: 'wavy', label: 'Wavy', prices: { 16: 65, 18: 85 }, photo: null }],
  sampleKit: { label: 'Sample kit', price: 199 },
  products: [{ id: 'p1', name: 'Swiss Lace Closure 4x4', image: null, category: 'Closures', handle: 'closures', description: 'Soft lace.', options: [{ id: 'v1', name: '16"', price: 82 }, { id: 'v2', name: '18"', price: 83 }] }],
  collections: [{ handle: 'closures', name: 'Closures' }],
  gallery: [],
  content: cleanContent(null),
})

describe('Storefront', () => {
  it('renders the buyer-guide sections in every premium theme', () => {
    for (const theme of ['tresses', 'couture', 'hearth'] as const) {
      const d = data(defaultDoc({ title: 'Shop', theme }))
      const html = renderToStaticMarkup(<Storefront data={d} template="home" base="/c/tok" />)
      expect(html, theme).toContain(GUIDE_COPY[theme][1])
      expect(html, theme).toContain('Buy wholesale')
      expect(html, theme).toContain('Message us on WhatsApp')
    }
  })
  it('wholesale invite is never blank: no WhatsApp goes to the contact page', () => {
    const d = { ...data(defaultDoc({ title: 'Shop', theme: 'tresses' })), whatsapp: null }
    const html = renderToStaticMarkup(<Storefront data={d} template="home" base="/c/tok" />)
    expect(html).toContain('Buy wholesale')
    expect(html).toContain('href="/c/tok/pages/contact"')
  })
  it('sends the wholesale invite to the wholesale page when the store has one', () => {
    const d = { ...data(defaultDoc({ title: 'Shop', theme: 'tresses' })), wholesale: true }
    expect(renderToStaticMarkup(<Storefront data={d} template="home" base="/c/tok" />)).toContain('href="/c/tok/wholesale"')
  })
  it('shows filters and sort on a collection with several products', () => {
    const d = data()
    d.products = [
      { ...d.products[0], id: 'p1', name: 'Body Wave Bundle', options: [{ id: 'v1', name: '16 Inch', price: 65 }, { id: 'v2', name: '18 Inch', price: 85 }] },
      { ...d.products[0], id: 'p2', name: 'Straight Bundle', options: [{ id: 'v3', name: '20 Inch', price: 83 }] },
    ]
    const html = renderToStaticMarkup(<Storefront data={d} template="collection" base="/c/tok" collection="all" />)
    expect(html).toContain('2 products')
    expect(html).toContain('Sort by')
    expect(html).toContain('Length')
    expect(html).toContain('Texture')
    expect(html).toContain('Body Wave Bundle')
  })
  it('renders every template', () => {
    for (const t of TEMPLATE_IDS) {
      const d = data()
      const html = renderToStaticMarkup(<Storefront data={d} template={t} base="/c/tok" product={d.products[0]} />)
      expect(html.length, t).toBeGreaterThan(200)
    }
  })
  it('renders the home page with links under the store address and no empty reviews', () => {
    const html = renderToStaticMarkup(<Storefront data={data()} template="home" base="/c/tok" />)
    expect(html).toContain('href="/c/tok/collections/all"')
    expect(html).toContain('Made for you')
    expect(html).toContain('https://wa.me/919884111108')
    expect(html).not.toContain('Add a real buyer review')
    expect(html).toContain('Bundle prices')
  })
  it('renders rich text safely', () => {
    const doc = defaultDoc()
    doc.templates.home = [makeSection('rich_text', {}, [{ type: 'text', settings: { text: '**Hi** <script>x</script> [a](javascript:alert(1))' } }])]
    const html = renderToStaticMarkup(<Storefront data={data(doc)} template="home" base="/c/tok" />)
    expect(html).toContain('<strong>')
    expect(html).not.toContain('<script>')
    expect(html).not.toContain('javascript:')
  })
  it('marks the selected section in the editor', () => {
    const d = data()
    const id = d.doc.templates.home[0].id
    const html = renderToStaticMarkup(<Storefront data={d} template="home" base="" editor={{ selected: id, onSelect: () => {} }} />)
    expect(html).toContain('Select Image banner')
    expect(html).toContain('Add a real buyer review')
  })
})

describe('under-price badge', () => {
  const render = (under: number) => {
    const doc = defaultDoc()
    doc.theme.card_under = under
    doc.templates.home = [makeSection('featured_collection')]
    return renderToStaticMarkup(<Storefront data={data(doc)} template="home" base="/c/tok" />)
  }
  it('shows only when the lowest price is below the amount', () => {
    expect(render(83)).toContain('Under $83')
    expect(render(82)).not.toContain('Under $')
    expect(render(0)).not.toContain('Under $')
  })
})

describe('sold-out products', () => {
  const render = (left: boolean, template: 'home' | 'product') => {
    const doc = defaultDoc()
    doc.templates.home = [makeSection('featured_collection')]
    const d = data(doc)
    d.products = d.products.map((p) => ({ ...p, options: p.options.map((o, i) => ({ ...o, soldOut: !(left && i === p.options.length - 1) })) }))
    return renderToStaticMarkup(<Storefront data={d} template={template} product={template === 'product' ? d.products[0] : undefined} base="/c/tok" />)
  }
  it('stay visible with a label and cannot be added to the order', () => {
    expect(render(false, 'home')).toContain('Sold out')
    const page = render(false, 'product')
    expect(page).toMatch(/<button[^>]*disabled=""[^>]*>Sold out</)
    expect(page).not.toContain('Add to cart')
    expect(page).toContain('Ask on WhatsApp')
  })
  it('let a buyer pick no more than what is left', () => {
    const d = data()
    const page = (left?: number) => renderToStaticMarkup(<Storefront data={d} template="product" product={{ ...d.products[0], options: [{ id: 'v1', name: 'Standard', price: 5, left }] }} base="/c/tok" />)
    expect(page(1)).toContain('1 in stock')
    expect(page(1)).toMatch(/<button[^>]*aria-label="More"[^>]*disabled=""/)
    for (const free of [page(5), page()]) {
      expect(free).not.toContain('in stock')
      expect(free).not.toMatch(/<button[^>]*aria-label="More"[^>]*disabled=""/)
    }
  })
  it('stay on sale while one option is left', () => {
    expect(render(true, 'home')).not.toContain('Sold out')
    expect(render(true, 'product')).toContain('Add to cart')
  })
})

describe('draft preview', () => {
  it('keeps the draft on every store link and shows the preview bar', () => {
    const d = { ...data(), previewTheme: 't_abc123' }
    const html = renderToStaticMarkup(<Storefront data={d} template="home" base="/c/tok" />)
    expect(html).toContain('href="/c/tok/collections/all?theme=t_abc123"')
    expect(html).toContain('Previewing the draft theme')
  })
  it('applies edited colour schemes and custom CSS scoped to the store', () => {
    const doc = defaultDoc()
    doc.theme.schemes[0][0] = '#123456'
    doc.theme.custom_css = 'h1{letter-spacing:.1em}</style><script>'
    const html = renderToStaticMarkup(<Storefront data={data(doc)} template="home" base="/c/tok" />)
    expect(html).toContain('#123456')
    expect(html).toContain('.site-root{h1{letter-spacing:.1em}')
    expect(html).not.toContain('<script>')
  })
})

describe('phase 3 sections', () => {
  it('renders every new section type', () => {
    const doc = defaultDoc()
    doc.templates.home = ['slideshow', 'multicolumn', 'collage', 'video', 'collection_list', 'featured_product', 'contact_form', 'newsletter'].map((t) => makeSection(t))
    doc.templates.home[3].settings.url = 'https://youtu.be/dQw4w9WgXcQ'
    const two = { ...data(doc), collections: [{ handle: 'closures', name: 'Closures' }, { handle: 'bundles', name: 'Bundles' }] }
    const html = renderToStaticMarkup(<Storefront data={two} template="home" base="/c/tok" />)
    expect(html).toContain('aria-roledescription="carousel"')
    expect(html).toContain('Easy to order')
    expect(html).toContain('youtube-nocookie.com/embed/dQw4w9WgXcQ')
    expect(html).toContain('href="/c/tok/collections/closures"')
    expect(html).toContain('Swiss Lace Closure 4x4')
    expect(html).toContain('Send us a message')
    expect(html).toContain('Subscribe')
  })
})

describe('pages, blog and menus', () => {
  const content = cleanContent({
    pages: [{ title: 'Shipping & Returns', body: 'We ship **worldwide**.' }],
    posts: [{ title: 'How to care for raw hair', excerpt: 'Five tips', body: 'Wash gently.', published: true, published_at: '2026-01-01T00:00:00Z', author: 'Team' }],
    menus: { main: [{ label: 'Shipping', link: '/pages/shipping-returns' }], footer: [{ label: 'Blog', link: '/blogs/news' }] },
  })
  const d = () => ({ ...data(), content })
  it('renders a custom page, the blog and a post', () => {
    const page = renderToStaticMarkup(<Storefront data={d()} template="page" base="/c/tok" page={content.pages[0]} />)
    expect(page).toContain('Shipping &amp; Returns')
    expect(page).toContain('<strong><span>worldwide</span></strong>')
    const blog = renderToStaticMarkup(<Storefront data={d()} template="blog" base="/c/tok" />)
    expect(blog).toContain('href="/c/tok/blogs/news/how-to-care-for-raw-hair"')
    const post = renderToStaticMarkup(<Storefront data={d()} template="article" base="/c/tok" post={content.posts[0]} />)
    expect(post).toContain('How to care for raw hair')
    expect(post).toContain('Team')
  })
  it('uses the Navigation menus in the header and footer, and shows the WhatsApp button', () => {
    const html = renderToStaticMarkup(<Storefront data={d()} template="home" base="/c/tok" />)
    expect(html).toContain('href="/c/tok/pages/shipping-returns"')
    expect(html).toContain('href="/c/tok/blogs/news"')
    expect(html).toContain('aria-label="Chat with us"')
  })
})

describe('languages and currencies', () => {
  it('shows a translated store with the language kept on links', () => {
    const base = data()
    const d: StoreData = {
      ...base,
      lang: 'fr',
      ui: { 'Add to order': 'Ajouter à la commande', 'per 100 g': 'les 100 g', Wavy: 'Ondulé' },
      content: { ...base.content, markets: { languages: ['fr', 'ar'], translations: {}, currencies: [{ code: 'EUR', rate: 0.9 }] } },
    }
    const html = renderToStaticMarkup(<Storefront data={d} template="home" base="/c/tok" />)
    expect(html).toContain('lang="fr"')
    expect(html).toContain('href="/c/tok/collections/all?lang=fr"')
    expect(html).toContain('Ajouter à la commande')
    expect(html).toContain('Ondulé')
    expect(html).toContain('Français')
    expect(html).toContain('<option value="EUR">EUR</option>')
  })
  it('writes Arabic right to left and leaves English links alone', () => {
    const base = data()
    const ar = renderToStaticMarkup(<Storefront data={{ ...base, lang: 'ar' }} template="home" base="/c/tok" />)
    expect(ar).toContain('dir="rtl"')
    const en = renderToStaticMarkup(<Storefront data={{ ...base, lang: 'en' }} template="home" base="/c/tok" />)
    expect(en).toContain('href="/c/tok/collections/all"')
    expect(en).not.toContain('<select')
  })
})

describe('theme presets', () => {
  it('renders every preset home page with its demo text', async () => {
    const { THEMES } = await import('@/lib/site/config')
    for (const t of THEMES) {
      const html = renderToStaticMarkup(<Storefront data={data(defaultDoc({ title: 'ARROW EXIM', theme: t }))} template="home" base="/c/tok" />)
      expect(html.length, t).toBeGreaterThan(1000)
    }
    const spark = renderToStaticMarkup(<Storefront data={data(defaultDoc({ theme: 'spark' }))} template="home" base="/c/tok" />)
    expect(spark).toContain('The pillow you will never want to leave')
    expect(spark).toContain('Swiss Lace Closure 4x4')
  })
})

describe('premium footer', () => {
  it('shows newsletter, brand, payments and back to top; Simple keeps the old look', () => {
    const doc = defaultDoc({ title: 'Ember Roasters', theme: 'ember' })
    const html = renderToStaticMarkup(<Storefront data={data(doc)} template="home" base="/c/tok" />)
    expect(html).toContain('Get first pour')
    // The starting payment names only show once the store can take payments.
    expect(html).not.toContain('Mastercard')
    expect(renderToStaticMarkup(<Storefront data={{ ...data(doc), checkout: true }} template="home" base="/c/tok" />)).toContain('Mastercard')
    expect(html).toContain('Back to top')
    expect(html).toMatch(/© \d{4} Ember Roasters/)
    doc.footer[0].settings.style = 'Simple'
    const simple = renderToStaticMarkup(<Storefront data={data(doc)} template="home" base="/c/tok" />)
    expect(simple).not.toContain('Back to top')
  })
})

describe('category row', () => {
  it('hides a one-category row on the live store', () => {
    const doc = defaultDoc()
    doc.templates.home = [makeSection('collection_list')]
    expect(renderToStaticMarkup(<Storefront data={data(doc)} template="home" base="/c/tok" />)).not.toContain('Shop by category')
  })
})
