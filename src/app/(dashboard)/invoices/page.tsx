"use client";

import { InvoicesManager } from "@/components/invoices/invoices-manager";

export default function InvoicesPage() {
  return (
    <div className="mx-auto max-w-3xl space-y-4 p-4 md:p-6">
      <div>
        <h1 className="text-2xl font-semibold">Invoices</h1>
        <p className="text-sm text-muted-foreground">Proforma and commercial invoices, numbered for you, from a quote, a store order or typed in.</p>
      </div>
      <InvoicesManager />
    </div>
  );
}
