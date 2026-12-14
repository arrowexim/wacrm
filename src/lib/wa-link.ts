// WhatsApp chat link for a phone number.
//
// In the OrchidBird phone app, whatsapp://send makes Android ask which app
// to use (WhatsApp or WhatsApp Business). wa.me links are claimed by
// personal WhatsApp and skip that choice, so they are used on the web only.

export function isSelloraApp(): boolean {
  return typeof navigator !== 'undefined' && /SelloraApp|ArrowEximApp/.test(navigator.userAgent)
}

export function whatsappHref(phone: string, text?: string): string {
  const digits = phone.replace(/\D/g, '')
  const t = text ? `&text=${encodeURIComponent(text)}` : ''
  return isSelloraApp() ? `whatsapp://send?phone=${digits}${t}` : `https://wa.me/${digits}${t ? `?${t.slice(1)}` : ''}`
}
