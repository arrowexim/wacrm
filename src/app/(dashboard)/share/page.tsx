"use client";

import { Suspense } from "react";
import { useSearchParams } from "next/navigation";
import { ShareManager, type ShareTab } from "@/components/share/share-manager";

const TABS: ShareTab[] = ["website", "orders", "payments", "domains", "pages", "blog", "navigation", "preferences", "embeds", "markets", "catalogue", "chat", "photos"];

function Inner() {
  const t = useSearchParams().get("tab") as ShareTab | null;
  return <ShareManager initialTab={t && TABS.includes(t) ? t : "catalogue"} />;
}

export default function SharePage() {
  return (
    <div className="mx-auto max-w-7xl space-y-4 p-4 md:p-6">
      <div>
        <h1 className="text-2xl font-semibold">Catalogue & website</h1>
        <p className="text-sm text-muted-foreground">Your shareable price list, the WhatsApp button for your website, and the photos the bot sends.</p>
      </div>
      <Suspense>
        <Inner />
      </Suspense>
    </div>
  );
}
