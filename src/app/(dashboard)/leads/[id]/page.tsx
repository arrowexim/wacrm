"use client";

import { use } from "react";
import { LeadDetail } from "@/components/sales/lead-detail";

export default function LeadPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  return (
    <div className="mx-auto max-w-3xl p-4 md:p-6">
      <LeadDetail id={id} backHref="/leads" chatHref={(c) => `/inbox?c=${c}`} />
    </div>
  );
}
