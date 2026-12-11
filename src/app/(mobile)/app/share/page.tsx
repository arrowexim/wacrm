"use client";

import { Suspense } from "react";
import { useSearchParams } from "next/navigation";
import { ShareManager, type ShareTab } from "@/components/share/share-manager";

const TABS: ShareTab[] = ["website", "pages", "blog", "navigation", "preferences", "embeds", "markets", "catalogue", "chat", "photos"];

function Inner() {
  const t = useSearchParams().get("tab") as ShareTab | null;
  return <ShareManager initialTab={t && TABS.includes(t) ? t : "catalogue"} />;
}

export default function SharePage() {
  return (
    <Suspense>
      <Inner />
    </Suspense>
  );
}
