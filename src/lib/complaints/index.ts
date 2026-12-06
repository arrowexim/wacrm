export const COMPLAINT_CATEGORIES = ['quality', 'shipping', 'wrong_item', 'missing', 'payment', 'other'] as const
export type ComplaintCategory = (typeof COMPLAINT_CATEGORIES)[number]
export const COMPLAINT_LABEL: Record<ComplaintCategory, string> = {
  quality: 'Quality',
  shipping: 'Shipping / delay',
  wrong_item: 'Wrong item',
  missing: 'Missing item',
  payment: 'Payment',
  other: 'Other',
}
