"use client";

import { Suspense } from "react";
import { useSearchParams } from "next/navigation";
import { OutboxManager, type OutboxTab } from "@/components/outbox/outbox-manager";

const TABS: OutboxTab[] = ["waiting", "done", "offer", "settings"];

function Inner() {
  const t = useSearchParams().get("tab") as OutboxTab | null;
  return <OutboxManager initialTab={t && TABS.includes(t) ? t : "waiting"} />;
}

export default function OutboxPage() {
  return (
    <div className="mx-auto max-w-3xl space-y-4 p-4 md:p-6">
      <div>
        <h1 className="text-2xl font-semibold">Buyer messages</h1>
        <p className="text-sm text-muted-foreground">Order-status replies, offers and review requests drafted by the agents, waiting for your OK.</p>
      </div>
      <Suspense>
        <Inner />
      </Suspense>
    </div>
  );
}
