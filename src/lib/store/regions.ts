// Which ways to pay a buyer sees, by their country. Global gateways show
// everywhere; regional ones show only where they work best (a store can
// switch any of them to "all countries"). If nothing is left for a
// country, every way to pay is shown so a buyer is never stuck.

const EU = ['AT', 'BE', 'BG', 'HR', 'CY', 'CZ', 'DK', 'EE', 'FI', 'FR', 'DE', 'GR', 'HU', 'IE', 'IT', 'LV', 'LT', 'LU', 'MT', 'NL', 'PL', 'PT', 'RO', 'SK', 'SI', 'ES', 'SE']
const AFRICA = ['NG', 'GH', 'KE', 'ZA', 'UG', 'TZ', 'RW', 'CM', 'CI', 'SN', 'ZM', 'MW', 'EG', 'ET', 'BJ', 'BF', 'ML', 'TG', 'SL', 'LR', 'GA', 'CD', 'MZ']

/** Where each regional way to pay is shown by default (null: everywhere). */
export const METHOD_REGION: Record<string, string[] | null> = {
  paypal: null,
  stripe: null,
  airwallex: null,
  checkoutcom: null,
  adyen: null,
  razorpay: ['IN'],
  cashfree: ['IN'],
  mollie: [...EU, 'GB', 'CH', 'NO', 'IS', 'LI'],
  square: ['US', 'GB', 'CA', 'AU', 'JP', 'IE', 'FR', 'ES'],
  flutterwave: AFRICA,
  paystack: ['NG', 'GH', 'KE', 'ZA', 'CI', 'EG'],
  cod: null,
  manual: null,
}

export const REGION_LABEL: Record<string, string> = {
  razorpay: 'India',
  cashfree: 'India',
  mollie: 'Europe and the UK',
  square: 'US, UK, Canada, Australia, Japan, Ireland, France, Spain',
  flutterwave: 'Africa',
  paystack: 'Nigeria, Ghana, Kenya, South Africa, Côte d’Ivoire, Egypt',
}

/** "region" (default) or "all" for each method the store has set. */
export type RegionPrefs = Record<string, 'region' | 'all'>

export const isRegional = (method: string) => Array.isArray(METHOD_REGION[method])

export function shownTo(method: string, country: string | null | undefined, prefs: RegionPrefs): boolean {
  const list = METHOD_REGION[method]
  if (!list || prefs[method] === 'all') return true
  if (!country) return true
  return list.includes(country.toUpperCase())
}

/** The ways to pay for this buyer, in the store's order. Never empty when the store has any. */
export function methodsFor<T extends string>(methods: T[], country: string | null | undefined, prefs: RegionPrefs): T[] {
  const c = country && /^[A-Za-z]{2}$/.test(country) ? country.toUpperCase() : null
  const out = methods.filter((m) => shownTo(m, c, prefs))
  return out.length ? out : methods
}
