"use client";

import { LeadsManager } from "@/components/sales/leads-manager";

export default function MobileLeads() {
  return (
    <div className="flex flex-col gap-3">
      <LeadsManager leadHref={(id) => `/app/leads/${id}`} />
    </div>
  );
}
