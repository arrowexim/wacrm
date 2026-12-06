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
    <Suspense>
      <Inner />
    </Suspense>
  );
}
