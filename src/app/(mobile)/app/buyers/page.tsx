"use client";

import { Suspense } from "react";
import { useSearchParams } from "next/navigation";
import { BuyersManager } from "@/components/insights/buyers-manager";

function Inner() {
  const t = useSearchParams().get("tab");
  return <BuyersManager base="/app/buyers" initialTab={t === "duplicates" || t === "segments" ? t : "buyers"} />;
}

export default function MobileBuyers() {
  return (
    <Suspense>
      <Inner />
    </Suspense>
  );
}
