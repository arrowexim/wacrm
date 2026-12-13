// Store search: products whose name, collection or description holds
// every word the buyer typed, best matches (name hits) first.
import type { StoreProduct } from './data'

const norm = (s: string) => s.toLowerCase().normalize('NFKD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9"]+/g, ' ').trim()

export function cleanQuery(q: unknown): string {
  return typeof q === 'string' ? q.replace(/\s+/g, ' ').trim().slice(0, 80) : ''
}

export function searchProducts(products: StoreProduct[], query: string): StoreProduct[] {
  const words = norm(query).split(' ').filter((w) => w.length > 0).slice(0, 8)
  if (!words.length) return []
  const scored: { p: StoreProduct; score: number }[] = []
  for (const p of products) {
    const name = norm(p.name)
    const all = `${name} ${norm(p.category ?? '')} ${norm(p.options.map((o) => o.name).join(' '))} ${norm(p.description)}`
    if (!words.every((w) => all.includes(w))) continue
    let score = words.filter((w) => name.includes(w)).length * 10
    if (name.startsWith(words[0])) score += 5
    scored.push({ p, score })
  }
  return scored.sort((a, b) => b.score - a.score || a.p.name.localeCompare(b.p.name)).map((x) => x.p)
}
