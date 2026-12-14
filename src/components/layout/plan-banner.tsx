"use client";

// A thin banner when the free trial is ending or the plan has ended.
// Nothing for free (comped) and paid accounts.

import { useEffect, useState } from "react";
import Link from "next/link";

interface B {
  access: boolean;
  days?: number;
  billing: { status: string; trial_ends_at: string | null } | null;
}

export function PlanBanner() {
  const [b, setB] = useState<B | null>(null);
  useEffect(() => {
    let live = true;
    fetch("/api/billing")
      .then((r) => (r.ok ? r.json() : null))
      .then((j) => live && j && !j.missing && setB({ ...j, days: j.billing?.trial_ends_at ? Math.ceil((Date.parse(j.billing.trial_ends_at) - Date.now()) / 86_400_000) : undefined }))
      .catch(() => undefined);
    return () => {
      live = false;
    };
  }, []);
  if (!b?.billing) return null;
  const { status, trial_ends_at } = b.billing;
  if (!b.access) {
    return (
      <div role="alert" className="mb-4 flex flex-wrap items-center gap-3 rounded-xl bg-red-50 p-3 text-sm text-red-900">
        <span className="flex-1">Your OrchidBird plan has ended. Choose a plan to keep your bot and store running.</span>
        <Link href="/settings?tab=billing" className="min-h-9 rounded-lg bg-red-900 px-3 font-medium leading-9 text-white">Choose a plan</Link>
      </div>
    );
  }
  if (status === "trialing" && trial_ends_at) {
    const days = b.days ?? 99;
    if (days > 3) return null;
    return (
      <div className="mb-4 flex flex-wrap items-center gap-3 rounded-xl bg-amber-50 p-3 text-sm text-amber-900">
        <span className="flex-1">Your free trial ends in {days} day{days === 1 ? "" : "s"}.</span>
        <Link href="/settings?tab=billing" className="min-h-9 rounded-lg border border-amber-900 px-3 font-medium leading-9">See plans</Link>
      </div>
    );
  }
  return null;
}
