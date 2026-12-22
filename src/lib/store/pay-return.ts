// Where a gateway's form POST may send the buyer back to: this site's own
// return pages only, never another address.

export function safeReturnPath(to: string | null): string | null {
  if (!to || !to.startsWith('/') || to.startsWith('//') || to.includes('\\')) return null
  return /^\/(c\/[A-Za-z0-9_-]+\/checkout\/return|store\/payments)(\?|$)/.test(to) ? to : null
}
