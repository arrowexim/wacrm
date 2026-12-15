"use client";

import { Suspense } from "react";
import { useSearchParams } from "next/navigation";
import { AnalyticsManager, type AnalyticsTab } from "@/components/insights/analytics-manager";
import { ShopAnalytics } from "@/components/mobile/shop/analytics";

const TABS: AnalyticsTab[] = ["sales", "countries", "products", "sources", "bot", "yield", "plan"];

function Inner() {
  const p = useSearchParams();
  const t = p.get("tab") as AnalyticsTab | null;
  // Store sales first; the full reports stay one tap away.
  if (!p.get("full") && !t) return <ShopAnalytics />;
  return <AnalyticsManager initialTab={t && TABS.includes(t) ? t : "sales"} />;
}

export default function AnalyticsPage() {
  return (
    <Suspense>
      <Inner />
    </Suspense>
  );
}
