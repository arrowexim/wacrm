"use client";

import { InvoicesManager } from "@/components/invoices/invoices-manager";

export default function MobileInvoices() {
  return <InvoicesManager viewHref={(id) => `/app/invoices/${id}`} />;
}
