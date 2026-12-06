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
    <Suspense>
      <Inner />
    </Suspense>
  );
}
