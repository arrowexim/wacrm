// Public share page: no sign-in. The token in the address is the only
// key, so keep it out of Referer headers and search engines.
import type { Metadata } from 'next'
import type { ReactNode } from 'react'
import { siteFontVars } from '@/lib/site/fonts'

export const metadata: Metadata = {
  referrer: 'no-referrer',
  robots: { index: false, follow: false },
}

export default function ShareLayout({ children }: { children: ReactNode }) {
  return <div className={`min-h-screen bg-background ${siteFontVars}`}>{children}</div>
}
