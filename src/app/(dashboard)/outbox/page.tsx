"use client";

import { PageHero } from "@/components/layout/page-hero";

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
    <div className="mx-auto max-w-5xl space-y-4">
      <PageHero title="Buyer messages" description={<>Order-status replies, offers and review requests drafted by the agents, waiting for your OK.</>} />
      <Suspense>
        <Inner />
      </Suspense>
    </div>
  );
}
