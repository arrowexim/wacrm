"use client";

import { Suspense } from "react";
import { useSearchParams } from "next/navigation";
import { ProductionManager } from "@/components/production/production-manager";

function Inner() {
  const tab = useSearchParams().get("tab");
  return <ProductionManager initialTab={tab === "workers" || tab === "quality" ? tab : "orders"} />;
}

export default function ProductionPage() {
  return (
    <div className="mx-auto max-w-3xl space-y-4 p-4 md:p-6">
      <div>
        <h1 className="text-2xl font-semibold">Production</h1>
        <p className="text-sm text-muted-foreground">Plan what to make, follow it through your work stages, and see each worker’s output and quality.</p>
      </div>
      <Suspense>
        <Inner />
      </Suspense>
    </div>
  );
}
