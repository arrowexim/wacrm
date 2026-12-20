"use client";

import { PageHero } from "@/components/layout/page-hero";

import { LeadsHub } from "@/components/sales/leads-hub";

export default function LeadsPage() {
  return (
    <div className="mx-auto max-w-6xl space-y-4">
      <PageHero title="Leads" description={<>Every buyer enquiry in one place, scored hot, warm or cold, with an AI reply and follow-up reminders.</>} />
      <LeadsHub />
    </div>
  );
}
