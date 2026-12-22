// The ways to pay through hosted gateways: names, labels, currencies and key
// fields. No server code here, so the payments page in the browser can use it.

export type GatewayId = 'airwallex' | 'checkoutcom' | 'adyen' | 'square' | 'payglocal' | 'pingpong' | 'sezzle' | 'mollie' | 'cashfree' | 'flutterwave' | 'paystack'
export const GATEWAY_IDS: GatewayId[] = ['airwallex', 'checkoutcom', 'adyen', 'square', 'payglocal', 'pingpong', 'sezzle', 'mollie', 'cashfree', 'flutterwave', 'paystack']
export const isGateway = (v: unknown): v is GatewayId => typeof v === 'string' && (GATEWAY_IDS as string[]).includes(v)

export interface GatewayInfo {
  id: GatewayId
  name: string
  /** What the buyer sees at checkout. */
  checkoutLabel: string
  tagline: string
  fees: string
  region: string
  color: string
  currencies: string[]
  defaultCurrency: string
  keyIdLabel: string | null
  secretLabel: string
  secretHint: string
  keysUrl: string
  /** The company's own website, for its icon. */
  site: string
  /** A brand mark shipped with the app (public/pay), when there is one. */
  logo?: string
  requiresPhone: boolean
  /** A third field some gateways need (Adyen live prefix, PayGlocal key ID). */
  extraLabel?: string
  extraHint?: string
  /** The keys don't say live or test, so the merchant picks. */
  envChoice?: boolean
  /** Charges in the buyer's own currency when the store has a rate for it. */
  buyerCurrency: boolean
  /** The secret is a key file (several lines), not a one-line key. */
  secretIsKeyFile?: boolean
  /** The extra field must be filled in. */
  extraRequired?: boolean
}

export const GATEWAYS: Record<GatewayId, GatewayInfo> = {
  airwallex: {
    id: 'airwallex', site: 'airwallex.com', name: 'Airwallex', checkoutLabel: 'Card, Apple Pay or Google Pay', tagline: 'Global cards, Apple Pay, Google Pay and local methods in 160+ currencies.',
    fees: "Airwallex's own fees apply.", region: 'Worldwide', color: '#612FFF', currencies: ['USD', 'EUR', 'GBP', 'AUD', 'CAD', 'NZD', 'SGD', 'HKD', 'JPY', 'CHF', 'SEK', 'DKK', 'NOK', 'PLN', 'AED', 'SAR', 'ZAR', 'MYR', 'INR', 'CNY'], defaultCurrency: 'USD',
    keyIdLabel: 'Client ID', secretLabel: 'API key', secretHint: 'From Settings → Developer → API keys', keysUrl: 'https://www.airwallex.com/app/settings/developer', requiresPhone: false, envChoice: true, buyerCurrency: true,
  },
  checkoutcom: {
    id: 'checkoutcom', site: 'checkout.com', name: 'Checkout.com', checkoutLabel: 'Card or local payment method', tagline: 'Cards, Apple Pay, Google Pay and local methods worldwide.',
    fees: "Checkout.com's own fees apply.", region: 'Worldwide', color: '#186AFF', currencies: ['USD', 'EUR', 'GBP', 'AUD', 'CAD', 'NZD', 'SGD', 'HKD', 'JPY', 'CHF', 'SEK', 'DKK', 'NOK', 'PLN', 'AED', 'SAR', 'ZAR', 'MYR', 'INR', 'CNY'], defaultCurrency: 'USD',
    keyIdLabel: 'Processing channel ID', secretLabel: 'Secret key', secretHint: 'sk_… (or sk_sbox_… to test)', keysUrl: 'https://dashboard.checkout.com/developers/keys', requiresPhone: false, buyerCurrency: true,
  },
  adyen: {
    id: 'adyen', site: 'adyen.com', logo: '/pay/adyen.svg', name: 'Adyen', checkoutLabel: 'Card or local payment method', tagline: 'Cards, wallets and 250+ local methods worldwide (Pay by Link).',
    fees: "Adyen's own fees apply.", region: 'Worldwide', color: '#0ABF53', currencies: ['USD', 'EUR', 'GBP', 'AUD', 'CAD', 'NZD', 'SGD', 'HKD', 'JPY', 'CHF', 'SEK', 'DKK', 'NOK', 'PLN', 'AED', 'SAR', 'ZAR', 'MYR', 'INR', 'CNY'], defaultCurrency: 'USD',
    keyIdLabel: 'Merchant account', secretLabel: 'API key', secretHint: 'From Developers → API credentials', keysUrl: 'https://ca-test.adyen.com/ca/ca/config/api_credentials_new.shtml', requiresPhone: false,
    extraLabel: 'Live URL prefix', extraHint: 'Leave empty to use the test platform', buyerCurrency: true,
  },
  square: {
    id: 'square', site: 'squareup.com', logo: '/pay/square.svg', name: 'Square', checkoutLabel: 'Card, Apple Pay or Google Pay (Square)', tagline: 'Cards, Apple Pay and Google Pay in the US, UK, Canada, Australia, Japan and Europe.',
    fees: "Square's own fees apply.", region: 'US · UK · CA · AU · JP · EU', color: '#1A1A1A', currencies: ['USD', 'GBP', 'CAD', 'AUD', 'JPY', 'EUR'], defaultCurrency: 'USD',
    keyIdLabel: 'Location ID', secretLabel: 'Access token', secretHint: 'From Developer Console → Credentials', keysUrl: 'https://developer.squareup.com/apps', requiresPhone: false, envChoice: true, buyerCurrency: false,
  },
  payglocal: {
    id: 'payglocal', site: 'payglocal.in', name: 'PayGlocal', checkoutLabel: 'Card, Apple Pay, Google Pay or UPI (PayGlocal)', tagline: 'Built for Indian exporters: international cards, Apple Pay, Google Pay and local methods, paid out to your Indian bank.',
    fees: "PayGlocal's own fees apply.", region: 'Worldwide', color: '#1D4ED8', currencies: ['USD', 'EUR', 'GBP', 'AUD', 'CAD', 'SGD', 'AED', 'CHF', 'JPY', 'NZD', 'HKD', 'SAR', 'INR'], defaultCurrency: 'USD',
    keyIdLabel: 'Merchant ID', secretLabel: 'API key', secretHint: 'From PayGlocal Control Center (GCC) → API keys. A private key file works too.', keysUrl: 'https://gcc.prod.payglocal.in', requiresPhone: false,
    extraLabel: 'Private key ID (kid)', extraHint: 'Only if you pasted a private key file; leave empty for an API key', envChoice: true, buyerCurrency: true, secretIsKeyFile: true,
  },
  pingpong: {
    id: 'pingpong', site: 'pingpongx.com', name: 'PingPong', checkoutLabel: 'Card or local payment method (PingPong)', tagline: 'PingPong Checkout: international cards, Apple Pay, Google Pay and local wallets for cross-border sellers.',
    fees: "PingPong's own fees apply.", region: 'Worldwide', color: '#FF6A00', currencies: ['USD', 'EUR', 'GBP', 'AUD', 'CAD', 'NZD', 'SGD', 'HKD', 'JPY', 'CHF', 'SEK', 'DKK', 'NOK', 'PLN', 'AED', 'SAR', 'MYR', 'THB'], defaultCurrency: 'USD',
    keyIdLabel: 'Client ID (merchant number)', secretLabel: 'Salt (signing secret)', secretHint: 'From PingPong Checkout → Developer settings', keysUrl: 'https://business.pingpongx.com', requiresPhone: false,
    extraLabel: 'Acc ID (shop number)', extraHint: 'The shop number PingPong gave you', extraRequired: true, envChoice: true, buyerCurrency: true,
  },
  sezzle: {
    id: 'sezzle', site: 'sezzle.com', name: 'Sezzle', checkoutLabel: 'Pay in 4 interest-free (Sezzle)', tagline: 'Buy now, pay later: buyers in the US and Canada split the order into 4 interest-free payments; you are paid in full.',
    fees: "Sezzle's own fees apply.", region: 'US · CA', color: '#392558', currencies: ['USD', 'CAD'], defaultCurrency: 'USD',
    keyIdLabel: 'Public key', secretLabel: 'Private key', secretHint: 'From Sezzle Merchant Dashboard → Settings → API Keys', keysUrl: 'https://dashboard.sezzle.com/merchant', requiresPhone: false,
    envChoice: true, buyerCurrency: true,
  },
  cashfree: {
    id: 'cashfree', site: 'cashfree.com', name: 'Cashfree', checkoutLabel: 'UPI, cards and net banking (Cashfree)', tagline: 'UPI, cards, net banking and wallets. Popular in India.',
    fees: "Cashfree's own fees apply.", region: 'India', color: '#6933D3', currencies: ['INR', 'USD'], defaultCurrency: 'INR',
    keyIdLabel: 'App ID', secretLabel: 'Secret key', secretHint: 'cfsk_ma_prod_… (or cfsk_ma_test_… to test)', keysUrl: 'https://merchant.cashfree.com/merchants/pg/developers/api-keys', requiresPhone: true, buyerCurrency: false,
  },
  mollie: {
    id: 'mollie', site: 'mollie.com', name: 'Mollie', checkoutLabel: 'Card, iDEAL, Bancontact and more (Mollie)', tagline: 'Cards, iDEAL, Bancontact, Klarna and more. Best for Europe.',
    fees: "Mollie's own fees apply.", region: 'Europe', color: '#0A0A0A', currencies: ['EUR', 'GBP', 'USD', 'CHF', 'SEK', 'DKK', 'NOK', 'PLN'], defaultCurrency: 'EUR',
    keyIdLabel: null, secretLabel: 'API key', secretHint: 'live_… (or test_… to test)', keysUrl: 'https://my.mollie.com/dashboard/developers/api-keys', requiresPhone: false, buyerCurrency: true,
  },
  flutterwave: {
    id: 'flutterwave', site: 'flutterwave.com', name: 'Flutterwave', checkoutLabel: 'Card, mobile money and bank (Flutterwave)', tagline: 'Cards, mobile money and bank transfer across Africa.',
    fees: "Flutterwave's own fees apply.", region: 'Africa', color: '#F5A623', currencies: ['USD', 'NGN', 'GHS', 'KES', 'ZAR', 'UGX', 'TZS', 'RWF', 'XAF', 'XOF', 'EUR', 'GBP'], defaultCurrency: 'USD',
    keyIdLabel: null, secretLabel: 'Secret key', secretHint: 'FLWSECK-… (or FLWSECK_TEST-… to test)', keysUrl: 'https://app.flutterwave.com/dashboard/settings/apis/live', requiresPhone: false, buyerCurrency: true,
  },
  paystack: {
    id: 'paystack', site: 'paystack.com', name: 'Paystack', checkoutLabel: 'Card, bank and mobile money (Paystack)', tagline: 'Cards, bank and mobile money in Nigeria, Ghana, Kenya and South Africa.',
    fees: "Paystack's own fees apply.", region: 'Africa', color: '#0BA4DB', currencies: ['NGN', 'GHS', 'KES', 'ZAR', 'USD'], defaultCurrency: 'NGN',
    keyIdLabel: null, secretLabel: 'Secret key', secretHint: 'sk_live_… (or sk_test_… to test)', keysUrl: 'https://dashboard.paystack.com/#/settings/developers', requiresPhone: false, buyerCurrency: false,
  },
}

