import type { ReactNode } from 'react'

export default function LegalLayout({ children }: { children: ReactNode }) {
  return (
    <main className="mx-auto max-w-3xl px-5 py-10 text-[15px] leading-relaxed [&_h1]:mb-2 [&_h1]:text-3xl [&_h1]:font-bold [&_h2]:mt-8 [&_h2]:mb-2 [&_h2]:text-xl [&_h2]:font-semibold [&_li]:ml-5 [&_li]:list-disc [&_p]:my-3 [&_ul]:my-3">
      <p className="mb-6 text-sm font-semibold tracking-wide text-fuchsia-600">ORCHIDBIRD</p>
      {children}
      <hr className="my-10" />
      <p className="text-sm text-muted-foreground">
        OrchidBird is operated by ARROW EXIM, #356/10, Boopathy Nagar, Industrial Estate, Keelkattalai, Chennai 600117, India · hello@orchidbird.com ·{' '}
        <a href="/privacy" className="underline">Privacy</a> · <a href="/terms" className="underline">Terms</a>
      </p>
    </main>
  )
}
