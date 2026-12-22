// What a buyer should see before checkout, built from the store's own
// shipping and payment settings (never typed by hand, so it can't drift).
import type { BuyerInfo } from './data'
import type { ShippingSettings } from '@/lib/store/settings'

/** Card and wallet brands each way to pay accepts, as buyers know them. */
const BRANDS: Record<string, string[]> = {
  paypal: ['PayPal', 'Visa', 'Mastercard', 'Amex'],
  stripe: ['Visa', 'Mastercard', 'Amex', 'Apple Pay', 'Google Pay'],
  razorpay: ['UPI', 'Visa', 'Mastercard', 'RuPay'],
  airwallex: ['Visa', 'Mastercard', 'Amex', 'Apple Pay', 'Google Pay'],
  checkoutcom: ['Visa', 'Mastercard', 'Amex', 'Apple Pay', 'Google Pay'],
  adyen: ['Visa', 'Mastercard', 'Amex', 'Apple Pay', 'Google Pay'],
  square: ['Visa', 'Mastercard', 'Amex', 'Apple Pay', 'Google Pay'],
  payglocal: ['Visa', 'Mastercard', 'Amex', 'Apple Pay', 'Google Pay', 'UPI'],
  pingpong: ['Visa', 'Mastercard', 'Amex', 'Apple Pay', 'Google Pay'],
  sezzle: ['Sezzle'],
  mollie: ['Visa', 'Mastercard', 'iDEAL', 'Bancontact'],
  cashfree: ['UPI', 'Visa', 'Mastercard', 'RuPay'],
  flutterwave: ['Visa', 'Mastercard'],
  paystack: ['Visa', 'Mastercard'],
  cod: ['Cash on delivery'],
  manual: ['Bank transfer'],
}
const ORDER = ['Visa', 'Mastercard', 'Amex', 'PayPal', 'Apple Pay', 'Google Pay', 'Sezzle', 'UPI', 'RuPay', 'iDEAL', 'Bancontact', 'Cash on delivery', 'Bank transfer']

export function payBrands(methods: string[]): string[] {
  const set = new Set(methods.flatMap((m) => BRANDS[m] ?? []))
  return ORDER.filter((b) => set.has(b))
}

export const BULK_TIERS = [{ min: 10, pct: 3 }, { min: 25, pct: 6 }, { min: 50, pct: 10 }, { min: 100, pct: 15 }]

export function buyerInfo(shipping: ShippingSettings, methods: string[]): BuyerInfo {
  const zone = shipping.zones.find((z) => z.countries.includes('*')) ?? shipping.zones[0]
  const rates = (zone?.rates ?? [])
    .map((r) => ({ name: r.name, from: r.kind === 'free' ? 0 : r.price, perKg: r.kind === 'weight' ? r.per_kg : 0, freeOver: r.free_over, days: r.days, free: r.kind === 'free' }))
    .sort((a, b) => a.from - b.from)
    .slice(0, 4)
  return {
    processing: shipping.processing,
    rates,
    feePct: shipping.fee_pct,
    feeLabel: shipping.fee_label,
    pay: payBrands(methods),
    bulk: shipping.volume_discounts ? BULK_TIERS : [],
  }
}

const usd = (n: number) => `$${n % 1 ? n.toFixed(2) : n}`

/** A Shipping & delivery page written from the store's own settings (shown when the owner hasn't written one). */
export function shippingPageBody(b: BuyerInfo): string {
  const out: string[] = []
  if (b.processing) out.push(`**When your order ships:** we pack and send it within ${b.processing} of payment.`)
  if (b.rates.length) {
    out.push('**Shipping options**')
    for (const r of b.rates) {
      const price = r.free ? 'free' : `${usd(r.from)}${r.perKg ? ` for the first kg, then ${usd(r.perKg)} for each extra kg` : ''}`
      out.push(`- ${r.name}: ${price}${r.days ? `, ${r.days}` : ''}${r.freeOver ? ` (free on orders over ${usd(r.freeOver)})` : ''}`)
    }
  }
  out.push('Delivery times do not include customs clearance, which can add a few days in your country. Any import duties or taxes are set by your country.')
  if (b.feePct) out.push(`A ${b.feeLabel ? b.feeLabel.toLowerCase() : 'payment fee'} of ${b.feePct}% is added at checkout.`)
  if (b.pay.length) out.push(`**Ways to pay:** ${b.pay.join(', ')}.`)
  out.push('You get a tracking number by email as soon as your parcel ships.')
  return out.join('\n\n')
}
