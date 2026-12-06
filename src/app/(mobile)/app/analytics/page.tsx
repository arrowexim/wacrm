"use client";

import { Suspense } from "react";
import { useSearchParams } from "next/navigation";
import { AnalyticsManager, type AnalyticsTab } from "@/components/insights/analytics-manager";

const TABS: AnalyticsTab[] = ["sales", "countries", "products", "sources", "bot", "yield", "plan"];

function Inner() {
  const t = useSearchParams().get("tab") as AnalyticsTab | null;
  return <AnalyticsManager initialTab={t && TABS.includes(t) ? t : "sales"} />;
}

export default function AnalyticsPage() {
  return (
    <Suspense>
      <Inner />
    </Suspense>
  );
}
