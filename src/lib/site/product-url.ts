// Readable product addresses. No server code here: the storefront uses it in the browser.

/** A readable product address: the name as words, then the first 8 characters of its id (so it stays unique). */
export function productSlug(p: { id: string; name: string }): string {
  const words = p.name.normalize('NFKD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/&/g, ' and ').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 70).replace(/-+$/, '')
  const short = p.id.replace(/-/g, '').slice(0, 8)
  return words ? `${words}-${short}` : p.id
}

/** Finds a product by its readable address or by its plain id (old links keep working). */
export function findProduct<T extends { id: string; name: string }>(products: T[], key: string): T | undefined {
  const k = decodeURIComponent(key).toLowerCase()
  const byId = products.find((p) => p.id === k)
  if (byId) return byId
  const m = k.match(/-([0-9a-f]{8})$/)
  if (!m) return undefined
  const same = products.filter((p) => p.id.replace(/-/g, '').startsWith(m[1]))
  return same.find((p) => productSlug(p) === k) ?? same[0]
}
