"use client";

import { Suspense } from "react";
import { useSearchParams } from "next/navigation";
import { ProductionManager } from "@/components/production/production-manager";

function Inner() {
  const tab = useSearchParams().get("tab");
  return <ProductionManager initialTab={tab === "workers" || tab === "quality" ? tab : "orders"} />;
}

export default function MobileProduction() {
  return (
    <Suspense>
      <Inner />
    </Suspense>
  );
}
