"use client";

import { LeadsManager } from "@/components/sales/leads-manager";

export default function LeadsPage() {
  return (
    <div className="mx-auto max-w-3xl space-y-4 p-4 md:p-6">
      <div>
        <h1 className="text-2xl font-semibold">Leads</h1>
        <p className="text-sm text-muted-foreground">Every enquiry from WhatsApp, Alibaba, IndiaMART, TradeIndia, your website and more — scored hot, warm or cold.</p>
      </div>
      <LeadsManager />
    </div>
  );
}
