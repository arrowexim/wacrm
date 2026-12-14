// The OrchidBird app store: every connection and add-on in one place, with
// whether this business has it set up. Each app opens the page where it
// is set up; nothing here stores keys of its own.

export type AppCategory = 'Selling' | 'Store' | 'Marketplaces' | 'Social' | 'Marketing' | 'Payments' | 'AI & tools'

export interface AppInfo {
  id: string
  name: string
  category: AppCategory
  description: string
  href: string
  /** Short letters for the tile when there is no logo. */
  mark: string
  color: string
}

export const APPS: AppInfo[] = [
  { id: 'whatsapp', name: 'WhatsApp Business', category: 'Selling', description: 'Your WhatsApp number in the shared inbox, with templates and broadcasts.', href: '/settings?tab=whatsapp', mark: 'WA', color: '#25D366' },
  { id: 'ai_connectors', name: 'AI connectors', category: 'AI & tools', description: 'Claude, GPT, Gemini, Grok, DeepSeek, Mistral and 10 more, plus OrchidBird inside Claude and ChatGPT.', href: '/settings?tab=ai', mark: '✦', color: '#6d4cff' },
  { id: 'ai_bot', name: 'AI sales bot', category: 'AI & tools', description: 'Answers buyers on WhatsApp with your prices, sends invoices and hands over to you.', href: '/settings?tab=ai', mark: 'AI', color: '#5b3df0' },
  { id: 'paypal_checkout', name: 'PayPal checkout', category: 'Payments', description: 'Buyers pay for their basket on your store with PayPal or a card.', href: '/store/payments', mark: 'PP', color: '#003087' },
  { id: 'domain', name: 'Custom domain', category: 'Store', description: 'Open your store on your own address, like shop.yourbrand.com.', href: '/store/domains', mark: 'WWW', color: '#1b1722' },
  { id: 'chat_button', name: 'WhatsApp chat button', category: 'Store', description: 'A floating WhatsApp button on every page of your store.', href: '/store/embeds', mark: 'Chat', color: '#128C7E' },
  { id: 'ga4', name: 'Google Analytics 4', category: 'Store', description: 'See visitors and sales from your store in Google Analytics.', href: '/store/preferences', mark: 'GA', color: '#E37400' },
  { id: 'meta_pixel', name: 'Meta Pixel', category: 'Store', description: 'Measure Facebook and Instagram ads that bring buyers to your store.', href: '/store/preferences', mark: 'Px', color: '#0866FF' },
  { id: 'wix', name: 'Wix', category: 'Marketplaces', description: 'Sync products, orders and stock with your Wix store.', href: '/store/marketplaces', mark: 'Wix', color: '#000000' },
  { id: 'shopify', name: 'Shopify', category: 'Marketplaces', description: 'Sync products, orders and stock with your Shopify store.', href: '/store/marketplaces', mark: 'S', color: '#5E8E3E' },
  { id: 'woocommerce', name: 'WooCommerce', category: 'Marketplaces', description: 'Sync products, orders and stock with WooCommerce.', href: '/store/marketplaces', mark: 'Woo', color: '#7F54B3' },
  { id: 'etsy', name: 'Etsy', category: 'Marketplaces', description: 'Bring Etsy orders in and keep stock in step.', href: '/store/marketplaces', mark: 'Etsy', color: '#F1641E' },
  { id: 'ebay', name: 'eBay', category: 'Marketplaces', description: 'Bring eBay orders in and keep stock in step.', href: '/store/marketplaces', mark: 'eBay', color: '#0064D2' },
  { id: 'amazon', name: 'Amazon', category: 'Marketplaces', description: 'Bring Amazon orders in and keep stock in step.', href: '/store/marketplaces', mark: 'a', color: '#232F3E' },
  { id: 'tiktok_shop', name: 'TikTok Shop', category: 'Marketplaces', description: 'Sync products, orders and stock with your TikTok Shop.', href: '/store/marketplaces', mark: 'TS', color: '#010101' },
  { id: 'bigcommerce', name: 'BigCommerce', category: 'Marketplaces', description: 'Sync products, orders and stock with BigCommerce.', href: '/store/marketplaces', mark: 'BC', color: '#121118' },
  { id: 'squarespace', name: 'Squarespace', category: 'Marketplaces', description: 'Sync products, orders and stock with Squarespace Commerce.', href: '/store/marketplaces', mark: 'Sq', color: '#000000' },
  { id: 'walmart', name: 'Walmart', category: 'Marketplaces', description: 'Bring Walmart Marketplace orders in and keep stock in step.', href: '/store/marketplaces', mark: 'W', color: '#0071CE' },
  { id: 'facebook', name: 'Facebook & Instagram', category: 'Social', description: 'Post and schedule to your Page and Instagram, and answer comments.', href: '/social', mark: 'f', color: '#1877F2' },
  { id: 'threads', name: 'Threads', category: 'Social', description: 'Post and schedule to Threads.', href: '/social', mark: '@', color: '#000000' },
  { id: 'linkedin', name: 'LinkedIn', category: 'Social', description: 'Post to your LinkedIn page.', href: '/social', mark: 'in', color: '#0A66C2' },
  { id: 'pinterest', name: 'Pinterest', category: 'Social', description: 'Pin your products to boards.', href: '/social', mark: 'P', color: '#E60023' },
  { id: 'tiktok', name: 'TikTok', category: 'Social', description: 'Post videos to TikTok.', href: '/social', mark: 'TT', color: '#000000' },
  { id: 'youtube', name: 'YouTube', category: 'Social', description: 'Upload videos and Shorts to your channel.', href: '/social', mark: 'YT', color: '#FF0000' },
  { id: 'google_business', name: 'Google Business Profile', category: 'Social', description: 'Post updates to your Google listing.', href: '/social', mark: 'G', color: '#4285F4' },
  { id: 'ads', name: 'Meta & Google Ads', category: 'Marketing', description: 'Run and watch ad campaigns from OrchidBird.', href: '/ads', mark: 'Ads', color: '#F59E0B' },
  { id: 'email_sending', name: 'Email sending', category: 'Marketing', description: 'Send email campaigns from your own domain (Amazon SES).', href: '/settings?tab=email-sending', mark: '@', color: '#232F3E' },
  { id: 'email_verify', name: 'Email verification', category: 'Marketing', description: 'Check addresses before a campaign so fewer emails bounce.', href: '/settings?tab=email-verify', mark: '✓', color: '#16A34A' },
  { id: 'lead_capture', name: 'Lead capture', category: 'Selling', description: 'Website forms and ads leads land in Leads with an instant WhatsApp reply.', href: '/leads', mark: 'L', color: '#DB2777' },
  { id: 'api', name: 'Claude and API keys', category: 'AI & tools', description: 'Let Claude or your own tools work with OrchidBird through an API key.', href: '/settings?tab=api', mark: 'API', color: '#D97757' },
  { id: 'webhooks', name: 'Webhooks', category: 'AI & tools', description: 'Tell your other systems when something happens in OrchidBird.', href: '/settings?tab=api', mark: '⇄', color: '#475569' },
]

export const APP_CATEGORIES: AppCategory[] = ['Selling', 'Store', 'Payments', 'Marketplaces', 'Social', 'Marketing', 'AI & tools']
