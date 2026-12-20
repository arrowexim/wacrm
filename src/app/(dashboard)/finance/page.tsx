"use client";

import { PageHero } from "@/components/layout/page-hero";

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
    <div className="mx-auto max-w-5xl space-y-4">
      <PageHero title="Finance" description={<>Expenses, supplier payments, money received, GST &amp; LUT and cash flow, in rupees.</>} />
      <Suspense>
        <Inner />
      </Suspense>
    </div>
  );
}
