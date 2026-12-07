// Public enquiry form: any website can link to it or show it in a frame.
import { notFound } from 'next/navigation'
import { supabaseAdmin } from '@/lib/automations/admin-client'
import { captureByToken } from '@/lib/leads/capture-data'
import { CaptureForm } from '@/components/capture/capture-form'

export const dynamic = 'force-dynamic'

export default async function EnquiryFormPage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params
  const cap = await captureByToken(supabaseAdmin(), token)
  if (!cap) notFound()
  return (
    <CaptureForm
      token={token}
      mode="form"
      business={cap.business}
      title={cap.title || `Contact ${cap.business}`}
      intro={cap.intro || 'Tell us what you need. We usually reply within a few minutes on WhatsApp.'}
      thankYou={cap.thank_you || 'Thank you! We have your message and will reply shortly.'}
      askCompany={cap.ask_company}
      askCountry={cap.ask_country}
      quoteHref={cap.quote_enabled ? `/q/${token}` : null}
      catalogue={[]}
      currency={cap.quote_currency}
    />
  )
}
