"use client";

import { Suspense } from "react";
import { useSearchParams } from "next/navigation";
import { BuyersManager } from "@/components/insights/buyers-manager";

function Inner() {
  const t = useSearchParams().get("tab");
  return <BuyersManager initialTab={t === "duplicates" || t === "segments" ? t : "buyers"} />;
}

export default function BuyersPage() {
  return (
    <div className="mx-auto max-w-3xl space-y-4 p-4 md:p-6">
      <div>
        <h1 className="text-2xl font-semibold">Buyers</h1>
        <p className="text-sm text-muted-foreground">Every buyer scored by what they bought and how recently. Open one to see chats, quotes, orders, invoices and payments together.</p>
      </div>
      <Suspense>
        <Inner />
      </Suspense>
    </div>
  );
}
