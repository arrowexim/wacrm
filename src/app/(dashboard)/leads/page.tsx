"use client";

import { LeadsManager } from "@/components/sales/leads-manager";

export default function LeadsPage() {
  return (
    <div className="mx-auto max-w-6xl space-y-4 p-4 md:p-6">
      <div>
        <h1 className="text-2xl font-semibold">Leads</h1>
        <p className="text-sm text-muted-foreground">Every buyer enquiry in one place, scored hot, warm or cold, with an AI reply and follow-up reminders.</p>
      </div>
      <LeadsManager />
    </div>
  );
}
