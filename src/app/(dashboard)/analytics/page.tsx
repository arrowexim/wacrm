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
    <div className="mx-auto max-w-3xl space-y-4 p-4 md:p-6">
      <div>
        <h1 className="text-2xl font-semibold">Analytics</h1>
        <p className="text-sm text-muted-foreground">Sales by month with a forecast, countries, products, lead sources, the bot, production yield and what to make next.</p>
      </div>
      <Suspense>
        <Inner />
      </Suspense>
    </div>
  );
}
