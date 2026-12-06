// ============================================================
// Courier tracking links. No carrier API keys needed: each carrier's
// public tracking page takes the number in its URL.
// ============================================================

export const CARRIERS = {
  dhl: { label: 'DHL Express', url: (n: string) => `https://www.dhl.com/global-en/home/tracking/tracking-express.html?submit=1&tracking-id=${n}` },
  fedex: { label: 'FedEx', url: (n: string) => `https://www.fedex.com/fedextrack/?trknbr=${n}` },
  ups: { label: 'UPS', url: (n: string) => `https://www.ups.com/track?loc=en_US&tracknum=${n}` },
  aramex: { label: 'Aramex', url: (n: string) => `https://www.aramex.com/us/en/track/results?ShipmentNumber=${n}` },
  tnt: { label: 'TNT', url: (n: string) => `https://www.tnt.com/express/en_gc/site/shipping-tools/tracking.html?searchType=con&cons=${n}` },
  usps: { label: 'USPS', url: (n: string) => `https://tools.usps.com/go/TrackConfirmAction?tLabels=${n}` },
  delhivery: { label: 'Delhivery', url: (n: string) => `https://www.delhivery.com/track-v2/package/${n}` },
  other: { label: 'Other courier', url: () => null as string | null },
} as const

export type CarrierCode = keyof typeof CARRIERS

export function isCarrier(c: unknown): c is CarrierCode {
  return typeof c === 'string' && c in CARRIERS
}

/** Tracking numbers are letters, digits and dashes; anything else is dropped. */
export function cleanTrackingNumber(raw: string): string {
  return raw.replace(/[^A-Za-z0-9-]/g, '').slice(0, 40)
}

export function trackingUrl(carrier: string | null | undefined, number: string | null | undefined): string | null {
  if (!carrier || !number || !isCarrier(carrier)) return null
  const n = cleanTrackingNumber(number)
  if (!n) return null
  return CARRIERS[carrier].url(encodeURIComponent(n))
}

export function shippedMessage(carrier: CarrierCode, number: string): string {
  const url = trackingUrl(carrier, number)
  return (
    `Good news - your order has shipped with ${CARRIERS[carrier].label}.\n` +
    `Tracking number: ${number}` +
    (url ? `\nTrack it here: ${url}` : '') +
    `\n\nDelivery times don't include customs clearance, which can add a few days.`
  )
}
