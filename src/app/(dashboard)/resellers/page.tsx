"use client";

import { Suspense } from "react";
import { useSearchParams } from "next/navigation";
import { ResellersManager, type ResellerTab } from "@/components/resellers/resellers-manager";

const TABS: ResellerTab[] = ["resellers", "tiers", "standing", "due"];

function Inner() {
  const t = useSearchParams().get("tab") as ResellerTab | null;
  return <ResellersManager initialTab={t && TABS.includes(t) ? t : "resellers"} />;
}

export default function ResellersPage() {
  return (
    <div className="mx-auto max-w-3xl space-y-4 p-4 md:p-6">
      <div>
        <h1 className="text-2xl font-semibold">Resellers</h1>
        <p className="text-sm text-muted-foreground">Salons, shops and distributors who buy again: price tiers, reorder reminders and standing orders.</p>
      </div>
      <Suspense>
        <Inner />
      </Suspense>
    </div>
  );
}
