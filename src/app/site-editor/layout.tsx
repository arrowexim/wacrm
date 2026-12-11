import type { Metadata } from 'next'
import type { ReactNode } from 'react'
import { siteFontVars } from '@/lib/site/fonts'

export const metadata: Metadata = { title: 'Theme editor', robots: { index: false, follow: false } }

export default function SiteEditorLayout({ children }: { children: ReactNode }) {
  return <div className={siteFontVars}>{children}</div>
}
