"use client";

import { PageHero } from "@/components/layout/page-hero";

import { Suspense } from "react";
import { useSearchParams } from "next/navigation";
import { BuyersManager } from "@/components/insights/buyers-manager";

function Inner() {
  const t = useSearchParams().get("tab");
  return <BuyersManager initialTab={t === "duplicates" || t === "segments" ? t : "buyers"} />;
}

export default function BuyersPage() {
  return (
    <div className="mx-auto max-w-5xl space-y-4">
      <PageHero title="Buyers" description={<>Every buyer scored by what they bought and how recently. Open one to see chats, quotes, orders, invoices and payments together.</>} />
      <Suspense>
        <Inner />
      </Suspense>
    </div>
  );
}
