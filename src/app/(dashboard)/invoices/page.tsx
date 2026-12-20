"use client";

import { PageHero } from "@/components/layout/page-hero";

import { InvoicesManager } from "@/components/invoices/invoices-manager";

export default function InvoicesPage() {
  return (
    <div className="mx-auto max-w-5xl space-y-4">
      <PageHero title="Invoices" description={<>Proforma and commercial invoices, numbered for you, from a quote, a store order or typed in.</>} />
      <InvoicesManager />
    </div>
  );
}
