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
    <Suspense>
      <Inner />
    </Suspense>
  );
}
