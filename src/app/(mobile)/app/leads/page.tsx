"use client";

import { LeadsManager } from "@/components/sales/leads-manager";
import { LeadFeeds } from "@/components/sales/lead-feeds";

export default function MobileLeads() {
  return (
    <div className="flex flex-col gap-3">
      <LeadFeeds compact />
      <LeadsManager leadHref={(id) => `/app/leads/${id}`} />
    </div>
  );
}
