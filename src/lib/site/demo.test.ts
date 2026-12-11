import { describe, expect, it } from 'vitest'
import { defaultDoc } from './doc'
import { fillDemoImages, storePhotos } from './demo'

describe('demo photos', () => {
  it('collects unique https photos from the store', () => {
    const photos = storePhotos({
      gallery: [{ key: 'a', image: 'https://x/a.jpg', caption: '', url: '' }],
      priceRows: [{ code: 'w', label: 'W', prices: {}, photo: 'https://x/a.jpg' }, { code: 'c', label: 'C', prices: {}, photo: null }],
      products: [{ id: '1', name: 'P', image: 'http://insecure/p.jpg', category: null, handle: null, description: '', options: [] }, { id: '2', name: 'Q', image: 'https://x/q.jpg', category: null, handle: null, description: '', options: [] }],
    })
    expect(photos).toEqual(['https://x/a.jpg', 'https://x/q.jpg'])
  })
  it('fills only empty photo spots and leaves the input alone', () => {
    const doc = defaultDoc({ theme: 'velocity' })
    const before = JSON.stringify(doc)
    const out = fillDemoImages(doc, ['https://x/1.jpg', 'https://x/2.jpg'])
    expect(JSON.stringify(doc)).toBe(before)
    const slides = out.templates.home[0].blocks
    expect(slides.every((b) => String(b.settings.image).startsWith('https://x/'))).toBe(true)
    expect(fillDemoImages(doc, [])).toBe(doc)
    const banner = defaultDoc({ theme: 'spark' })
    banner.templates.home[0].settings.image = 'https://mine/hero.jpg'
    expect(fillDemoImages(banner, ['https://x/1.jpg']).templates.home[0].settings.image).toBe('https://mine/hero.jpg')
  })
})
