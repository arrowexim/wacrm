"use client";

import { LeadsHub } from "@/components/sales/leads-hub";

export default function MobileLeads() {
  return (
    <div className="flex flex-col gap-3">
      <LeadsHub leadHref={(id) => `/app/leads/${id}`} />
    </div>
  );
}
