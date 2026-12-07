"use client";

import { useEffect, useState } from "react";
import { BarChart3, Globe, List } from "lucide-react";
import { LeadsManager } from "./leads-manager";
import { CaptureSettings } from "./capture-settings";
import { LeadReport } from "./lead-report";
import { cn } from "@/lib/utils";

type Tab = "leads" | "get" | "report";
const TABS: { id: Tab; label: string; icon: typeof List }[] = [
  { id: "leads", label: "Leads", icon: List },
  { id: "get", label: "Get leads", icon: Globe },
  { id: "report", label: "Report", icon: BarChart3 },
];

/** Leads with its two helpers: getting leads (form, quote page, instant reply) and the source report. */
export function LeadsHub({ leadHref }: { leadHref?: (id: string) => string }) {
  const [tab, setTab] = useState<Tab>("leads");
  useEffect(() => {
    const t = new URLSearchParams(window.location.search).get("tab");
    // eslint-disable-next-line react-hooks/set-state-in-effect
    if (t === "get" || t === "report") setTab(t);
  }, []);
  const go = (t: Tab) => {
    setTab(t);
    const u = new URL(window.location.href);
    if (t === "leads") u.searchParams.delete("tab");
    else u.searchParams.set("tab", t);
    window.history.replaceState(null, "", u);
  };
  return (
    <div className="flex flex-col gap-3">
      <div className="flex gap-1 rounded-2xl border bg-card p-1" role="tablist">
        {TABS.map((t) => (
          <button
            key={t.id}
            role="tab"
            aria-selected={tab === t.id}
            onClick={() => go(t.id)}
            className={cn("flex h-9 flex-1 items-center justify-center gap-1.5 rounded-xl text-sm font-semibold", tab === t.id ? "bg-primary text-primary-foreground" : "text-muted-foreground")}
          >
            <t.icon className="size-4" aria-hidden="true" /> {t.label}
          </button>
        ))}
      </div>
      {tab === "leads" && <LeadsManager leadHref={leadHref} />}
      {tab === "get" && <CaptureSettings />}
      {tab === "report" && <LeadReport />}
    </div>
  );
}
