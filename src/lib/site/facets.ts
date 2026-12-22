// Collection filters: facets read from the products themselves (option
// names like "18 Inch / Body Wave", product names, sizes), so every store
// gets filters without setting anything up. Client-safe (no server imports).
import type { StoreProduct } from './data'

export const FACET_KEYS = ['length', 'texture', 'colour', 'size'] as const
export type FacetKey = (typeof FACET_KEYS)[number]
export const FACET_LABELS: Record<FacetKey, string> = { length: 'Length', texture: 'Texture', colour: 'Colour', size: 'Size' }

export interface Facet {
  key: FacetKey
  label: string
  values: { value: string; count: number }[]
}

export type SortKey = 'featured' | 'price-asc' | 'price-desc' | 'name'
export const SORTS: { key: SortKey; label: string }[] = [
  { key: 'featured', label: 'Featured' },
  { key: 'price-asc', label: 'Price, low to high' },
  { key: 'price-desc', label: 'Price, high to low' },
  { key: 'name', label: 'Name, A to Z' },
]

export interface FilterState {
  picked: Partial<Record<FacetKey, string[]>>
  inStock: boolean
  min: number | null
  max: number | null
  sort: SortKey
}

export const EMPTY_FILTERS: FilterState = { picked: {}, inStock: false, min: null, max: null, sort: 'featured' }

// Longest phrases first, so "kinky straight" is not also read as "straight".
const TEXTURES = [
  'kinky straight', 'kinky curly', 'jerry curl', 'spring curl', 'body wave', 'deep wave', 'deep curly', 'loose wave', 'water wave',
  'natural wave', 'loose deep', 'yaki straight', 'afro kinky', 'straight', 'wavy', 'curly', 'coily',
]
const COLOURS: [RegExp, string][] = [
  [/\b1b\b/i, 'Natural black (1B)'],
  [/\bnatural black\b/i, 'Natural black (1B)'],
  [/\bjet black\b|\bdyed black\b/i, 'Jet black'],
  [/\b613\b|\bplatinum blonde\b/i, '613 Blonde'],
  [/\bhoney( blonde)?\b/i, 'Honey'],
  [/\b(grey|gray|silver)\b/i, 'Grey'],
  [/\brose gold\b/i, 'Rose gold'],
  [/\bblonde\b/i, 'Blonde'],
  [/\bburgundy\b|\b99j\b/i, 'Burgundy'],
  [/\bbrown\b/i, 'Brown'],
  [/\bblack\b/i, 'Black'],
  [/\bwhite\b/i, 'White'],
  [/\bred\b/i, 'Red'],
  [/\bpink\b/i, 'Pink'],
  [/\bblue\b|\bnavy\b/i, 'Blue'],
  [/\bgreen\b|\bolive\b/i, 'Green'],
  [/\b(gold|golden)\b/i, 'Gold'],
  [/\bbeige\b|\bnude\b/i, 'Beige'],
]
const SIZE_WORD = /^(xxs|xs|s|m|l|xl|xxl|xxxl|[2-5]xl|free size|one size)$/i
const PACK = /\b(\d+(?:\.\d+)?)\s?(ml|l|g|kg|oz|lb)\b/i

const title = (x: string) => x.replace(/\b\w/g, (c) => c.toUpperCase())

/** The facet values one product has, from its name and its options. */
export function productFacets(p: StoreProduct): Record<FacetKey, string[]> {
  const out: Record<FacetKey, Set<string>> = { length: new Set(), texture: new Set(), colour: new Set(), size: new Set() }
  const texts = [p.name, ...p.options.map((o) => o.name)]
  for (const raw of texts) {
    const text = raw.toLowerCase()
    for (const m of text.matchAll(/(\d{1,2}(?:\.\d)?)\s*(?:"|''|”|inch(?:es)?\b|in\b)/g)) {
      const n = Number(m[1])
      if (n >= 4 && n <= 60) out.length.add(`${n}"`)
    }
    for (const m of text.matchAll(/(\d{2,3})\s*cm\b/g)) out.length.add(`${Number(m[1])} cm`)
    let rest = ` ${text} `
    for (const t of TEXTURES) {
      const re = new RegExp(`\\b${t}\\b`)
      if (re.test(rest)) {
        out.texture.add(title(t))
        rest = rest.replace(new RegExp(`\\b${t}\\b`, 'g'), ' ')
      }
    }
    let crest = text
    for (const [re, label] of COLOURS) {
      if (re.test(crest)) {
        out.colour.add(label)
        crest = crest.replace(new RegExp(re.source, 'gi'), ' ')
      }
    }
  }
  for (const o of p.options) {
    for (const part of o.name.split(/\s*[/|,·]\s*|\s+-\s+/)) {
      const x = part.trim()
      if (SIZE_WORD.test(x)) out.size.add(x.length <= 4 ? x.toUpperCase() : title(x.toLowerCase()))
      const pack = x.match(PACK)
      if (pack) out.size.add(`${Number(pack[1])} ${pack[2].toLowerCase()}`)
    }
  }
  return { length: [...out.length], texture: [...out.texture], colour: [...out.colour], size: [...out.size] }
}

const ORDER_SIZE = ['XXS', 'XS', 'S', 'M', 'L', 'XL', 'XXL', 'XXXL']
function sortValues(key: FacetKey, values: string[]): string[] {
  const num = (v: string) => parseFloat(v)
  if (key === 'length') return values.sort((a, b) => num(a) - num(b))
  if (key === 'size') return values.sort((a, b) => {
    const ia = ORDER_SIZE.indexOf(a), ib = ORDER_SIZE.indexOf(b)
    if (ia >= 0 && ib >= 0) return ia - ib
    if (!Number.isNaN(num(a)) && !Number.isNaN(num(b))) return num(a) - num(b)
    return a.localeCompare(b)
  })
  return values.sort((a, b) => a.localeCompare(b))
}

/** Facets worth showing for a list: only those with two or more values. */
export function buildFacets(products: StoreProduct[]): Facet[] {
  const counts: Record<FacetKey, Map<string, number>> = { length: new Map(), texture: new Map(), colour: new Map(), size: new Map() }
  for (const p of products) {
    const f = productFacets(p)
    for (const k of FACET_KEYS) for (const v of f[k]) counts[k].set(v, (counts[k].get(v) ?? 0) + 1)
  }
  return FACET_KEYS.filter((k) => counts[k].size >= 2).map((k) => ({
    key: k,
    label: FACET_LABELS[k],
    values: sortValues(k, [...counts[k].keys()]).slice(0, 40).map((value) => ({ value, count: counts[k].get(value) ?? 0 })),
  }))
}

export function lowestPrice(p: StoreProduct): number {
  const open = p.options.filter((o) => !o.soldOut)
  const list = (open.length ? open : p.options).map((o) => o.price).filter((x) => x > 0)
  return list.length ? Math.min(...list) : 0
}

export const isSoldOut = (p: StoreProduct) => p.options.length > 0 && p.options.every((o) => o.soldOut)

/** The products that pass the filters, in the chosen order. */
export function applyFilters(products: StoreProduct[], f: FilterState): StoreProduct[] {
  const active = FACET_KEYS.filter((k) => (f.picked[k] ?? []).length)
  let list = products.filter((p) => {
    if (f.inStock && isSoldOut(p)) return false
    const price = lowestPrice(p)
    if (f.min !== null && price < f.min) return false
    if (f.max !== null && price >= f.max) return false
    if (!active.length) return true
    const facets = productFacets(p)
    return active.every((k) => (f.picked[k] ?? []).some((v) => facets[k].includes(v)))
  })
  if (f.sort === 'price-asc') list = [...list].sort((a, b) => lowestPrice(a) - lowestPrice(b))
  else if (f.sort === 'price-desc') list = [...list].sort((a, b) => lowestPrice(b) - lowestPrice(a))
  else if (f.sort === 'name') list = [...list].sort((a, b) => a.name.localeCompare(b.name))
  return list
}

export function activeCount(f: FilterState): number {
  return FACET_KEYS.reduce((n, k) => n + (f.picked[k]?.length ?? 0), 0) + (f.inStock ? 1 : 0) + (f.min !== null || f.max !== null ? 1 : 0)
}

/** Read filters from a query string (?length=18",20"&stock=1&min=10&max=90&sort=price-asc). */
export function parseFilters(search: string): FilterState {
  const q = new URLSearchParams(search)
  const picked: FilterState['picked'] = {}
  for (const k of FACET_KEYS) {
    const v = q.get(k)
    if (v) picked[k] = v.split(',').map((x) => x.trim()).filter(Boolean).slice(0, 20)
  }
  const num = (x: string | null) => (x && Number.isFinite(Number(x)) && Number(x) >= 0 ? Number(x) : null)
  const sort = q.get('sort') as SortKey | null
  return { picked, inStock: q.get('stock') === '1', min: num(q.get('min')), max: num(q.get('max')), sort: SORTS.some((s) => s.key === sort) ? (sort as SortKey) : 'featured' }
}

/** Write filters into a query string, keeping other parameters (lang, theme). */
export function filtersToSearch(base: string, f: FilterState): string {
  const q = new URLSearchParams(base)
  for (const k of FACET_KEYS) {
    const v = f.picked[k]
    if (v?.length) q.set(k, v.join(','))
    else q.delete(k)
  }
  if (f.inStock) q.set('stock', '1')
  else q.delete('stock')
  for (const k of ['min', 'max'] as const) {
    if (f[k] !== null) q.set(k, String(f[k]))
    else q.delete(k)
  }
  if (f.sort !== 'featured') q.set('sort', f.sort)
  else q.delete('sort')
  const s = q.toString()
  return s ? `?${s}` : ''
}

/** Up to four bands with round edges (25, 50, 100…), from the spread of prices. */
export function priceBands(prices: number[]): [number | null, number | null][] {
  if (prices.length < 2) return [];
  const sorted = [...prices].sort((a, b) => a - b);
  const nice = (x: number) => {
    const step = x < 20 ? 5 : x < 100 ? 10 : x < 500 ? 50 : x < 2000 ? 100 : 500;
    return Math.max(step, Math.round(x / step) * step);
  };
  const cuts = [...new Set([0.25, 0.5, 0.75].map((q) => nice(sorted[Math.floor(q * (sorted.length - 1))])))]
    .filter((c) => c > sorted[0] && c < sorted[sorted.length - 1]);
  if (!cuts.length) return [];
  const out: [number | null, number | null][] = [[null, cuts[0]]];
  for (let i = 1; i < cuts.length; i++) out.push([cuts[i - 1], cuts[i]]);
  out.push([cuts[cuts.length - 1], null]);
  return out;
}

