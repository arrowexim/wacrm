import { describe, expect, it } from 'vitest'
import { renderToStaticMarkup } from 'react-dom/server'
import { createElement } from 'react'
import { demoPath, demoView } from './demo-nav'
import { premiumDemoStore } from './demo'
import { defaultDoc } from './doc'
import { PREMIUM_IDS } from './premium'
import { productSlug } from './product-url'
import type { StoreData } from './data'
import { Storefront } from '@/components/site/storefront'

const base = { title: 'X', whatsapp: '10000000000', products: [], collections: [], gallery: [], priceRows: [], wholesale: true } as unknown as StoreData

describe('theme demo links', () => {
  it('every link on every page of every theme opens a page', () => {
    for (const id of PREMIUM_IDS) {
      const data = { ...premiumDemoStore(id, base), doc: defaultDoc({ theme: id }) } as StoreData
      const doc = defaultDoc({ title: data.title, theme: id })
      const seen = new Set<string>()
      const queue = ['/']
      while (queue.length) {
        const path = queue.pop()!
        if (seen.has(path)) continue
        seen.add(path)
        const v = demoView(data, path)
        if (path !== '/') expect(v.template, `${id} ${path}`).not.toBe('home')
        const html = renderToStaticMarkup(createElement(Storefront, { data, doc, base: '', ...v }))
        for (const m of html.matchAll(/href="(\/[^"#]*)/g)) if (!/^\/(manifest|_next)/.test(m[1])) queue.push(m[1].replace(/&amp;/g, '&'))
      }
      expect(seen.size, id).toBeGreaterThan(14)
    }
  }, 60_000)
  it('opens the product that was clicked, searches and saved items', () => {
    const data = premiumDemoStore('ember', base)
    const p = data.products[3]
    expect(demoView(data, `/products/${productSlug(p)}`).product?.id).toBe(p.id)
    expect(demoView(data, '/search?q=cup').query).toBe('cup')
    expect(demoView(data, '/saved').collection).toBe('saved')
    expect(demoView(data, demoPath(data, 'article', productSlug)).post).toBeTruthy()
  })
})
