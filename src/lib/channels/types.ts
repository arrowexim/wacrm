// Shared shapes for every store / marketplace connector.

export interface ImportVariant {
  externalVariantId: string
  name: string
  sku: string | null
  price: number | null
  /** What the connector needs to set stock later (Wix inventory item, Shopify inventory item, Woo product:variation). */
  inventoryItemId: string | null
  revision: string | null
  tracked: boolean | null
  /** Current quantity when the store tracks it. */
  qty: number | null
}

export interface ImportProduct {
  externalProductId: string
  name: string
  imageUrl: string | null
  optionName: string | null
  variants: ImportVariant[]
}

export interface AbandonedCart {
  id: string
  createdAt: string
  recovered: boolean
  firstName: string | null
  lastName: string | null
  email: string | null
  phone: string | null
  currency: string
  total: number
  lines: { name: string; option: string | null; qty: number; price: number }[]
  checkoutUrl: string | null
}

export interface ProductDetails {
  pageUrl: string | null
  description: string | null
  imageUrl: string | null
  visible: boolean
}

export interface OrderItem {
  external_product_id: string | null
  external_variant_id: string | null
  name: string
  option: string | null
  sku: string | null
  qty: number
  price: number | null
}

/** Statuses use one vocabulary for every store (as Wix names them). */
export interface MappedOrder {
  external_id: string
  number: string | null
  status: 'APPROVED' | 'CANCELED' | string | null
  payment_status: 'PAID' | 'PARTIALLY_PAID' | 'NOT_PAID' | 'REFUNDED' | string | null
  fulfillment_status: 'FULFILLED' | 'PARTIALLY_FULFILLED' | 'NOT_FULFILLED' | string | null
  currency: string | null
  total: number | null
  buyer_name: string | null
  buyer_email: string | null
  buyer_phone: string | null
  country: string | null
  items: OrderItem[]
  ordered_at: string | null
  external_updated_at: string | null
}

export interface StockPush {
  inventoryItemId: string
  revision: string | null
  quantity: number
}

export interface StockResult {
  id: string
  ok: boolean
  revision?: string
  error?: string
}

export interface ConnectInfo {
  /** Stable id of the store (Wix site id, shop domain, site URL). */
  externalId: string
  name?: string
  currency?: string | null
  catalogVersion?: string | null
  settings?: Record<string, unknown>
  /** Why products can't be imported for this store, if they can't. */
  productsUnsupported?: string | null
}

export interface ChannelAdapter {
  kind: string
  label: string
  /** Checks the credentials and reads store facts. */
  connect(): Promise<ConnectInfo>
  canImportProducts(): boolean
  listCatalog(): Promise<ImportProduct[]>
  /** Product page, description and main photo per store product (for Google / Meta feeds). */
  productDetails?(): Promise<Map<string, ProductDetails>>
  /** One page of orders updated after `since`, oldest first. */
  ordersPage(since: string, cursor: string | null): Promise<{ orders: MappedOrder[]; next: string | null }>
  canPushStock(): boolean
  /** Fresh revisions for stock items, when the store needs them. */
  freshRevisions?(): Promise<Map<string, string | null>>
  /** Carts buyers left at checkout, changed since `since` (ISO). */
  abandonedCarts?(since: string): Promise<AbandonedCart[]>
  setStock(items: StockPush[]): Promise<StockResult[]>
}

/** A paid, approved order is a sale that takes stock. */
export function isSale(o: Pick<MappedOrder, 'status' | 'payment_status'>): boolean {
  return o.status === 'APPROVED' && (o.payment_status === 'PAID' || o.payment_status === 'PARTIALLY_PAID')
}

/** Whole units for stores (no negatives, no fractions). */
export const storeQty = (qty: number) => Math.max(0, Math.floor(Number(qty) || 0))

export const toMoney = (s: string | number | undefined | null) => {
  if (s === undefined || s === null || s === '') return null
  const n = Number(s)
  return Number.isFinite(n) && n >= 0 ? Math.round(n * 100) / 100 : null
}
