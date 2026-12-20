"use client";

// Locks the app once the free trial or paid plan has ended. Settings stays
// open so the owner can choose a plan; comped, trial and paid accounts pass.

import { useEffect, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { Lock } from "lucide-react";

/** Paths that stay open after the plan ends, so the owner can pay or sign out. */
export function isOpenPath(pathname: string): boolean {
  return pathname === "/settings" || pathname.startsWith("/settings/") || pathname === "/app/more";
}

export function PlanGate({ children }: { children: React.ReactNode }) {
  const pathname = usePathname() ?? "";
  const [locked, setLocked] = useState(false);
  useEffect(() => {
    let live = true;
    fetch("/api/billing")
      .then((r) => (r.ok ? r.json() : null))
      .then((j) => live && j && !j.missing && j.billing && setLocked(j.access === false))
      .catch(() => undefined);
    return () => {
      live = false;
    };
  }, [pathname]);
  if (!locked || isOpenPath(pathname)) return <>{children}</>;
  return (
    <div role="alert" className="mx-auto flex max-w-md flex-col items-center gap-4 py-16 text-center">
      <span className="grid h-14 w-14 place-items-center rounded-2xl bg-primary/10 text-primary">
        <Lock className="h-6 w-6" />
      </span>
      <h1 className="text-2xl font-semibold">Your free trial has ended</h1>
      <p className="text-sm text-muted-foreground">
        Your data is safe. Choose a plan to keep using OrchidBird: your inbox, store, invoices and everything else open again straight away.
      </p>
      <Link href="/settings?tab=billing" className="min-h-10 rounded-lg bg-primary px-5 text-sm font-medium leading-10 text-primary-foreground">
        Choose a plan
      </Link>
    </div>
  );
}
