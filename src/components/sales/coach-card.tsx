"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { ChevronDown, Flame, MessageCircle, Sparkles } from "lucide-react";
import { cn } from "@/lib/utils";
import { isSelloraApp, whatsappHref } from "@/lib/wa-link";

interface Pick { id: string; name: string; phone: string | null; score: string; reasons: string[]; next_step: string | null; draft: string | null }

/** AI deal coach: today's best leads, why, and a ready message. */
export function CoachCard({ leadHref }: { leadHref: (id: string) => string }) {
  const [picks, setPicks] = useState<Pick[] | null>(null);
  const [open, setOpen] = useState(true);
  useEffect(() => {
    fetch("/api/leads/coach")
      .then((r) => (r.ok ? r.json() : { picks: [] }))
      .then((j) => setPicks(j.picks ?? []))
      .catch(() => setPicks([]));
    try {
      // eslint-disable-next-line react-hooks/set-state-in-effect
      if (window.localStorage.getItem("sellora.coach.closed") === new Date().toDateString()) setOpen(false);
    } catch {
      /* storage unavailable */
    }
  }, []);
  if (!picks?.length) return null;
  const inApp = isSelloraApp();
  const toggle = () => {
    setOpen(!open);
    try {
      window.localStorage.setItem("sellora.coach.closed", open ? new Date().toDateString() : "");
    } catch {
      /* storage unavailable */
    }
  };
  return (
    <section className="rounded-2xl border border-primary/30 bg-primary/5">
      <button onClick={toggle} className="flex w-full items-center gap-2 p-3 text-left">
        <Sparkles className="size-4 text-primary" aria-hidden="true" />
        <span className="font-semibold">Work on these today</span>
        <span className="text-xs text-muted-foreground">AI coach · {picks.length}</span>
        <ChevronDown className={cn("ml-auto size-4 transition-transform", open && "rotate-180")} />
      </button>
      {open && (
        <ol className="flex flex-col gap-1.5 px-3 pb-3">
          {picks.map((p, i) => (
            <li key={p.id} className="flex items-center gap-2 rounded-xl bg-card p-2.5">
              <span className="flex size-6 flex-none items-center justify-center rounded-full bg-primary/15 text-xs font-bold text-primary">{i + 1}</span>
              <Link href={leadHref(p.id)} className="min-w-0 flex-1">
                <span className="flex items-center gap-1.5">
                  <span className="truncate text-sm font-semibold">{p.name}</span>
                  {p.score === "hot" && <Flame className="size-3.5 flex-none text-destructive" />}
                </span>
                <span className="block truncate text-xs text-muted-foreground">{p.next_step ? `→ ${p.next_step}` : p.reasons.join(" · ")}</span>
              </Link>
              {p.phone && (
                <a
                  href={whatsappHref(p.phone, p.draft ?? undefined)}
                  target={inApp ? undefined : "_blank"}
                  rel="noreferrer"
                  aria-label={`WhatsApp ${p.name}`}
                  title={p.draft ? "Open WhatsApp with the AI's ready message" : "Open WhatsApp"}
                  className="flex size-9 flex-none items-center justify-center rounded-xl border bg-background text-primary"
                >
                  <MessageCircle className="size-4" />
                </a>
              )}
            </li>
          ))}
        </ol>
      )}
    </section>
  );
}
