"use client";

import { use } from "react";
import { LeadDetail } from "@/components/sales/lead-detail";

export default function MobileLeadPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  return <LeadDetail id={id} backHref="/app/leads" chatHref={(c) => `/inbox?c=${c}`} />;
}
