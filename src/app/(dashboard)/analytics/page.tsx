"use client";

import { PageHero } from "@/components/layout/page-hero";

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
    <div className="mx-auto max-w-5xl space-y-4">
      <PageHero title="Analytics" description={<>Sales by month with a forecast, countries, products, lead sources, the bot, production yield and what to make next.</>} />
      <Suspense>
        <Inner />
      </Suspense>
    </div>
  );
}
