"use client";

import { Suspense } from "react";
import { useSearchParams } from "next/navigation";
import { FinanceManager, type FinanceTab } from "@/components/finance/finance-manager";

const TABS: FinanceTab[] = ["expenses", "suppliers", "receipts", "gst", "cashflow"];

function Inner() {
  const t = useSearchParams().get("tab") as FinanceTab | null;
  return <FinanceManager initialTab={t && TABS.includes(t) ? t : "expenses"} />;
}

export default function FinancePage() {
  return (
    <div className="mx-auto max-w-3xl space-y-4 p-4 md:p-6">
      <div>
        <h1 className="text-2xl font-semibold">Finance</h1>
        <p className="text-sm text-muted-foreground">Expenses, supplier payments, money received, GST &amp; LUT and cash flow, in rupees.</p>
      </div>
      <Suspense>
        <Inner />
      </Suspense>
    </div>
  );
}
