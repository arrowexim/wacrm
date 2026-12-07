// Public get-a-quote page: the buyer picks products and quantities,
// sees the price straight away and sends the request.
import { notFound } from 'next/navigation'
import { supabaseAdmin } from '@/lib/automations/admin-client'
import { captureByToken, chatPrefill, quoteCatalogue } from '@/lib/leads/capture-data'
import { CaptureForm } from '@/components/capture/capture-form'

export const dynamic = 'force-dynamic'

export default async function QuotePage({ params, searchParams }: { params: Promise<{ token: string }>; searchParams: Promise<{ c?: string }> }) {
  const { token } = await params
  const { c } = await searchParams
  const db = supabaseAdmin()
  const cap = await captureByToken(db, token)
  if (!cap || !cap.quote_enabled) notFound()
  const [catalogue, prefill] = await Promise.all([quoteCatalogue(db, cap.account_id), chatPrefill(db, cap.account_id, c ?? null)])
  return (
    <CaptureForm
      token={token}
      mode="quote"
      business={cap.business}
      title={`Get a quote from ${cap.business}`}
      intro="Pick products and quantities, see your price, and send. We confirm on WhatsApp or email."
      thankYou={cap.thank_you || 'Thank you! Your quote request is in. We will confirm it shortly.'}
      askCompany={cap.ask_company}
      askCountry={cap.ask_country}
      quoteHref={null}
      catalogue={catalogue}
      currency={cap.quote_currency}
      prefill={prefill}
      conversationId={prefill ? (c ?? null) : null}
    />
  )
}
