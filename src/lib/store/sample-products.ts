// Sample products from a theme's demo store, for a new store to try a
// theme with. Each one is marked (external_key "sample:<theme>:<n>", and a
// note at the end of its description) so it can be told apart and removed
// in one go. Prices are the theme's sample prices; there are no reviews.

import { isPremium, PREMIUM_DEMO, PREMIUM_IDS, productImage, type PremiumId } from '@/lib/site/premium'

export const SAMPLE_PREFIX = 'sample:'
export const SAMPLE_NOTE = 'Sample product: replace it with your own or remove the samples in Products.'

export interface SampleProduct {
  key: string
  name: string
  category: string
  description: string
  image: string
  price: number
  optionName: string | null
  options: string[]
}

export const isSampleKey = (k: string | null | undefined) => !!k && k.startsWith(SAMPLE_PREFIX)

/** The theme to take samples from: the one asked for, else the store's, else Lustre. */
export function sampleTheme(asked: unknown, current: unknown): PremiumId {
  if (typeof asked === 'string' && isPremium(asked)) return asked
  if (typeof current === 'string' && isPremium(current)) return current
  return PREMIUM_IDS.includes('lustre' as PremiumId) ? ('lustre' as PremiumId) : PREMIUM_IDS[0]
}

export function sampleProducts(theme: PremiumId): SampleProduct[] {
  return PREMIUM_DEMO[theme].products.map((p, i) => ({
    key: `${SAMPLE_PREFIX}${theme}:${i + 1}`,
    name: p.name,
    category: p.category,
    description: `${p.description}\n\n${SAMPLE_NOTE}`,
    image: productImage(theme, i),
    price: p.price,
    optionName: p.options?.length ? 'Option' : null,
    options: p.options?.length ? p.options : ['Default'],
  }))
}
