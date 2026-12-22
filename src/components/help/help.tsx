"use client";

// In-app help: the "How it works" button and side panel for the page you
// are on, the Help Center list, and the welcome tour for new users.

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useMemo, useState } from "react";
import { ArrowRight, CheckCircle2, CircleHelp, Lightbulb, Plug, Search, X } from "lucide-react";
import { Sheet, SheetContent, SheetTitle } from "@/components/ui/sheet";
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog";
import { GUIDES, TOUR, guideFor, type Guide } from "@/lib/help/guides";
import { MODULES } from "@/lib/navigation/modules";

/** The guide for the page at this address. */
export function guideForPath(pathname: string): Guide | null {
  if (pathname === "/settings" || pathname.startsWith("/settings")) return guideFor("settings");
  if (pathname.startsWith("/store/products")) return guideFor("products");
  const mod = [...MODULES].sort((a, b) => b.href.length - a.href.length).find((m) => pathname === m.href || pathname.startsWith(m.href + "/"));
  return mod ? guideFor(mod.id) : null;
}

const colorOf = (id: string) => MODULES.find((m) => m.id === id)?.color ?? "#4f46e5";
function GuideIcon({ id, className = "size-5" }: { id: string | null | undefined; className?: string }) {
  const m = MODULES.find((x) => x.id === id);
  if (id === "mcp") return <Plug className={className} />;
  return m ? <m.icon className={className} /> : <CircleHelp className={className} />;
}

export function GuideBody({ g, compact = false }: { g: Guide; compact?: boolean }) {
  return (
    <div className="flex flex-col gap-5 text-sm">
      <p className="m-0 text-[15px] leading-relaxed text-foreground">{g.purpose}</p>
      <section>
        <h3 className="mb-2 text-xs font-bold uppercase tracking-[0.12em] text-muted-foreground">How to use it</h3>
        <ol className="m-0 flex list-none flex-col gap-2 p-0">
          {g.steps.map((s, i) => (
            <li key={i} className="flex gap-3">
              <span className="grid size-6 flex-none place-items-center rounded-full bg-gradient-to-br from-indigo-600 to-violet-600 text-[11px] font-bold text-white">{i + 1}</span>
              <span className="pt-0.5 leading-snug">{s}</span>
            </li>
          ))}
        </ol>
      </section>
      <section>
        <h3 className="mb-2 text-xs font-bold uppercase tracking-[0.12em] text-muted-foreground">Every option</h3>
        <dl className="m-0 flex flex-col gap-2">
          {g.options.map((o) => (
            <div key={o.name} className="rounded-xl border bg-card p-3">
              <dt className="flex items-center gap-1.5 font-semibold"><CheckCircle2 className="size-3.5 text-emerald-600" />{o.name}</dt>
              <dd className="m-0 mt-0.5 text-muted-foreground">{o.what}</dd>
            </div>
          ))}
        </dl>
      </section>
      {g.tips?.length ? (
        <section className="rounded-xl bg-amber-500/10 p-3">
          {g.tips.map((t) => (
            <p key={t} className="m-0 flex gap-2 text-amber-900 dark:text-amber-200"><Lightbulb className="mt-0.5 size-4 flex-none" />{t}</p>
          ))}
        </section>
      ) : null}
      {!compact && (
        <Link href={g.href} className="inline-flex h-10 w-fit items-center gap-2 rounded-xl bg-gradient-to-r from-indigo-600 to-violet-600 px-4 font-semibold text-white">
          Open {g.title} <ArrowRight className="size-4" />
        </Link>
      )}
    </div>
  );
}

/** "How it works" button for the header: opens the current page's guide. */
export function HelpButton() {
  const pathname = usePathname();
  const g = guideForPath(pathname);
  const [open, setOpen] = useState(false);
  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="flex h-9 items-center gap-1.5 rounded-full border bg-card px-3 text-sm font-medium text-muted-foreground transition-colors hover:border-primary/40 hover:text-foreground"
        title="How this page works"
      >
        <CircleHelp className="size-4" />
        <span className="hidden lg:inline">How it works</span>
      </button>
      <Sheet open={open} onOpenChange={setOpen}>
        <SheetContent side="right" className="w-full overflow-y-auto p-0 sm:max-w-md">
          <div className="sticky top-0 z-10 flex items-center gap-3 border-b bg-popover/95 p-4 backdrop-blur">
            <span className="grid size-10 place-items-center rounded-xl text-white" style={{ background: g ? colorOf(g.id) : "#4f46e5" }}><GuideIcon id={g?.id} /></span>
            <div className="min-w-0 flex-1">
              <p className="m-0 text-[11px] font-bold uppercase tracking-[0.12em] text-muted-foreground">How it works</p>
              <SheetTitle className="text-lg font-extrabold">{g?.title ?? "Help"}</SheetTitle>
            </div>
          </div>
          <div className="p-4">
            {g ? <GuideBody g={g} compact /> : <p className="text-sm text-muted-foreground">Pick any page in the Help Center to see how it works.</p>}
            <div className="mt-6 flex flex-wrap gap-2 border-t pt-4">
              <Link href="/help" onClick={() => setOpen(false)} className="inline-flex h-9 items-center rounded-xl border px-3 text-sm font-semibold">All guides</Link>
              <button type="button" onClick={() => { setOpen(false); startTour(); }} className="inline-flex h-9 items-center rounded-xl border px-3 text-sm font-semibold">Take the tour</button>
            </div>
          </div>
        </SheetContent>
      </Sheet>
    </>
  );
}

/* ---------------------------------------------------------------- tour */

const TOUR_KEY = "orchidbird.tour.done";
const TOUR_EVENT = "orchidbird:tour";
export function startTour() {
  window.dispatchEvent(new Event(TOUR_EVENT));
}

/** Shows once per browser for a new user, and again on "Take the tour". */
export function WelcomeTour() {
  const [step, setStep] = useState<number | null>(null);
  useEffect(() => {
    let done = false;
    try {
      done = localStorage.getItem(TOUR_KEY) === "1";
    } catch {
      done = true;
    }
    // eslint-disable-next-line react-hooks/set-state-in-effect -- show once, after hydration
    if (!done) setStep(0);
    const on = () => setStep(0);
    window.addEventListener(TOUR_EVENT, on);
    return () => window.removeEventListener(TOUR_EVENT, on);
  }, []);
  const finish = () => {
    try {
      localStorage.setItem(TOUR_KEY, "1");
    } catch {
      /* storage blocked */
    }
    setStep(null);
  };
  if (step === null) return null;
  const s = TOUR[step];
  const last = step === TOUR.length - 1;
  return (
    <Dialog open onOpenChange={(v: boolean) => !v && finish()}>
      <DialogContent className="overflow-hidden p-0 sm:max-w-md" showCloseButton={false}>
        <div className="relative bg-gradient-to-br from-indigo-600 via-violet-600 to-fuchsia-600 p-6 text-white">
          <button type="button" onClick={finish} aria-label="Close tour" className="absolute right-3 top-3 rounded-full p-1 text-white/80 hover:bg-white/15"><X className="size-4" /></button>
          <p className="m-0 text-xs font-bold uppercase tracking-[0.14em] text-white/80">Step {step + 1} of {TOUR.length}</p>
          <DialogTitle className="mt-1 text-2xl font-extrabold text-white">{s.title}</DialogTitle>
        </div>
        <div className="flex flex-col gap-4 p-6">
          <p className="m-0 text-[15px] leading-relaxed">{s.text}</p>
          <div className="flex gap-1.5" aria-hidden>{TOUR.map((_, i) => <span key={i} className={`h-1.5 flex-1 rounded-full ${i <= step ? "bg-gradient-to-r from-indigo-600 to-violet-600" : "bg-muted"}`} />)}</div>
          <div className="flex flex-wrap items-center gap-2">
            {step > 0 && <button type="button" onClick={() => setStep(step - 1)} className="h-10 rounded-xl border px-4 text-sm font-semibold">Back</button>}
            {s.href && <Link href={s.href} onClick={finish} className="h-10 rounded-xl border px-4 text-sm font-semibold leading-10">{s.cta}</Link>}
            <button type="button" onClick={() => (last ? finish() : setStep(step + 1))} className="ml-auto h-10 rounded-xl bg-gradient-to-r from-indigo-600 to-violet-600 px-5 text-sm font-semibold text-white">
              {last ? "Done" : step === 0 ? "Start the tour" : "Next"}
            </button>
          </div>
          {step === 0 && <button type="button" onClick={finish} className="self-start text-xs text-muted-foreground underline">Skip the tour</button>}
        </div>
      </DialogContent>
    </Dialog>
  );
}

/* ---------------------------------------------------------- help center */

export function HelpCenter() {
  const [q, setQ] = useState("");
  const [open, setOpen] = useState<string | null>(null);
  useEffect(() => {
    const id = window.location.hash.slice(1);
    // eslint-disable-next-line react-hooks/set-state-in-effect -- open a guide linked by #id once
    if (id && guideFor(id)) setOpen(id);
  }, []);
  const list = useMemo(() => {
    const w = q.toLowerCase().split(/\s+/).filter(Boolean);
    return GUIDES.filter((g) => w.every((x) => `${g.title} ${g.purpose} ${g.options.map((o) => o.name + " " + o.what).join(" ")} ${g.steps.join(" ")}`.toLowerCase().includes(x)));
  }, [q]);
  const g = open ? guideFor(open) : null;
  return (
    <div className="mx-auto flex w-full max-w-6xl flex-col gap-6">
      <section className="relative overflow-hidden rounded-3xl border bg-card/70 px-5 py-8 shadow-sm backdrop-blur sm:px-10">
        <div aria-hidden className="pointer-events-none absolute -left-24 -top-28 size-80 rounded-full bg-blue-300/30 blur-3xl dark:bg-blue-500/10" />
        <div aria-hidden className="pointer-events-none absolute -right-24 -top-16 size-96 rounded-full bg-violet-300/35 blur-3xl dark:bg-violet-500/15" />
        <div className="relative">
          <span className="inline-flex rounded-full border border-indigo-100 bg-indigo-50 px-3 py-1 text-[11px] font-bold tracking-wider text-indigo-600 dark:border-indigo-400/20 dark:bg-indigo-400/10 dark:text-indigo-300">HELP CENTER</span>
          <h1 className="mt-4 text-3xl font-extrabold tracking-tight sm:text-4xl">How can we <span className="text-brand-hero">help?</span></h1>
          <p className="mt-2 max-w-xl text-muted-foreground">Step-by-step guides for every page and every option. New here? Take the 1-minute tour.</p>
          <div className="mt-6 flex flex-wrap gap-3">
            <label className="relative block w-full max-w-lg">
              <Search className="pointer-events-none absolute left-4 top-1/2 size-5 -translate-y-1/2 text-muted-foreground" />
              <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search: invoice, WhatsApp template, payments…" aria-label="Search help" className="h-12 w-full rounded-2xl border bg-card pl-12 pr-4 text-base shadow-sm outline-none focus:border-primary/50 focus:ring-4 focus:ring-primary/15" />
            </label>
            <button type="button" onClick={startTour} className="h-12 rounded-2xl bg-gradient-to-r from-indigo-600 to-violet-600 px-5 font-semibold text-white shadow-lg shadow-indigo-500/25">Take the tour</button>
          </div>
        </div>
      </section>

      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {list.map((x) => {
          const c = colorOf(x.id);
          return (
            <button key={x.id} id={x.id} type="button" onClick={() => setOpen(x.id)} className="flex items-start gap-3.5 rounded-2xl border bg-card p-4 text-left shadow-sm transition-all hover:-translate-y-0.5 hover:shadow-[0_18px_40px_-24px_rgb(79_70_229_/_0.55)]">
              <span className="grid size-11 flex-none place-items-center rounded-xl" style={{ background: `${c}17`, color: c }}><GuideIcon id={x.id} /></span>
              <span className="min-w-0">
                <span className="block font-semibold">{x.title}</span>
                <span className="mt-1 line-clamp-2 block text-[13px] leading-snug text-muted-foreground">{x.purpose}</span>
                <span className="mt-2 block text-xs font-semibold text-primary">{x.steps.length} {x.steps.length === 1 ? "step" : "steps"} · {x.options.length} {x.options.length === 1 ? "option" : "options"} →</span>
              </span>
            </button>
          );
        })}
      </div>
      {list.length === 0 && <p className="text-center text-sm text-muted-foreground">No guide matches “{q}”.</p>}

      <Sheet open={!!g} onOpenChange={(v: boolean) => !v && setOpen(null)}>
        <SheetContent side="right" className="w-full overflow-y-auto p-0 sm:max-w-md">
          {g && (
            <>
              <div className="sticky top-0 z-10 flex items-center gap-3 border-b bg-popover/95 p-4 backdrop-blur">
                <span className="grid size-10 place-items-center rounded-xl text-white" style={{ background: colorOf(g.id) }}><GuideIcon id={g.id} /></span>
                <SheetTitle className="text-lg font-extrabold">{g.title}</SheetTitle>
              </div>
              <div className="p-4"><GuideBody g={g} /></div>
            </>
          )}
        </SheetContent>
      </Sheet>
    </div>
  );
}
