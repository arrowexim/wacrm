"use client";

// Buyers ranked by value and recency (A, B, C or lead), likely
// duplicates, and Buyer 360: everything about one buyer on one page.

import Link from "next/link";
import { useCallback, useEffect, useMemo, useState } from "react";
import { Copy, Loader2, Search } from "lucide-react";
import { toast } from "sonner";
import { cn } from "@/lib/utils";

interface Buyer {
  contact_id: string;
  name: string | null;
  phone: string | null;
  country: string | null;
  orders: number;
  value_usd: number;
  last_order_at: string | null;
  score: "A" | "B" | "C" | "lead";
}
interface Segment {
  key: string;
  label: string;
  hint: string;
  contact_ids: string[];
}
type BuyersTab = "buyers" | "segments" | "duplicates";
interface Dup {
  reason: string;
  contacts: { id: string; name: string | null; phone: string | null; email: string | null }[];
}

async function api<T>(url: string): Promise<T> {
  const res = await fetch(url);
  const body = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(body?.error ?? `Request failed (${res.status})`);
  return body as T;
}

const fieldCls = "h-10 w-full rounded-xl border bg-background px-3 text-sm focus:outline-none focus:ring-2 focus:ring-ring";
const chip = (on: boolean) =>
  cn("h-8 flex-none rounded-full px-3 text-xs font-semibold", on ? "bg-primary text-primary-foreground" : "bg-card text-muted-foreground border");
const SCORE_CLS = { A: "bg-primary text-primary-foreground", B: "bg-primary/15 text-primary", C: "bg-muted text-muted-foreground", lead: "border text-muted-foreground" };
const usd = (n: number) => `$${Number(n).toLocaleString("en", { maximumFractionDigits: 0 })}`;

export function BuyersManager({ base = "/buyers", initialTab = "buyers" }: { base?: string; initialTab?: BuyersTab }) {
  const [data, setData] = useState<{ buyers: Buyer[]; duplicates: Dup[]; segments?: Segment[] } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [tab, setTab] = useState<BuyersTab>(initialTab);
  const [openSeg, setOpenSeg] = useState<string | null>(null);
  const [score, setScore] = useState<"all" | "A" | "B" | "C" | "lead">("all");
  const [q, setQ] = useState("");
  const load = useCallback(async () => {
    try {
      setData(await api("/api/buyers"));
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    }
  }, []);
  useEffect(() => {
    void load();
  }, [load]);
  const shown = useMemo(() => {
    const t = q.trim().toLowerCase();
    return (data?.buyers ?? [])
      .filter((b) => score === "all" || b.score === score)
      .filter((b) => !t || [b.name, b.phone, b.country].some((x) => (x ?? "").toLowerCase().includes(t)))
      .slice(0, 300);
  }, [data, score, q]);
  const count = (s: Buyer["score"]) => (data?.buyers ?? []).filter((b) => b.score === s).length;

  return (
    <div className="flex flex-col gap-3">
      <div className="grid grid-cols-4 gap-2">
        {(["A", "B", "C", "lead"] as const).map((s) => (
          <button key={s} onClick={() => { setTab("buyers"); setScore(score === s ? "all" : s); }} className={cn("rounded-2xl border bg-card p-2.5 text-left", score === s && "border-primary")}>
            <div className="text-[11px] text-muted-foreground">{s === "lead" ? "Not bought yet" : `Score ${s}`}</div>
            <div className="text-lg font-bold">{count(s)}</div>
          </button>
        ))}
      </div>
      <p className="text-[11px] text-muted-foreground">A: $1,000+ or 3+ orders, bought in the last 4 months. B: bought this year. C: bought before that.</p>
      <div className="flex gap-1.5">
        <button onClick={() => setTab("buyers")} className={chip(tab === "buyers")}>Buyers</button>
        <button onClick={() => setTab("segments")} className={chip(tab === "segments")}>Segments</button>
        <button onClick={() => setTab("duplicates")} className={chip(tab === "duplicates")}>
          Possible duplicates{data?.duplicates.length ? ` (${data.duplicates.length})` : ""}
        </button>
      </div>
      {error && <p className="text-sm text-destructive">{error}</p>}
      {!data ? (
        <Loader2 className="mx-auto size-5 animate-spin text-muted-foreground" />
      ) : tab === "buyers" ? (
        <>
          <div className="relative">
            <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" aria-hidden="true" />
            <label htmlFor="buyer-search" className="sr-only">Search buyers</label>
            <input id="buyer-search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search name, phone, country…" className={cn(fieldCls, "pl-9")} />
          </div>
          <ul className="flex flex-col gap-1.5">
            {shown.map((b) => (
              <li key={b.contact_id}>
                <Link href={`${base}/${b.contact_id}`} className="flex items-center gap-2 rounded-xl border bg-card p-2.5 text-sm">
                  <span className={cn("flex size-7 flex-none items-center justify-center rounded-full text-[11px] font-bold", SCORE_CLS[b.score])}>{b.score === "lead" ? "–" : b.score}</span>
                  <div className="min-w-0 flex-1">
                    <div className="truncate font-medium">{b.name || b.phone || "Buyer"}</div>
                    <div className="truncate text-xs text-muted-foreground">
                      {[b.country, b.orders ? `${b.orders} orders` : "no orders yet", b.last_order_at ? `last ${b.last_order_at.slice(0, 10)}` : null].filter(Boolean).join(" · ")}
                    </div>
                  </div>
                  {b.value_usd > 0 && <span className="font-semibold">{usd(b.value_usd)}</span>}
                </Link>
              </li>
            ))}
          </ul>
        </>
      ) : tab === "segments" ? (
        <Segments buyers={data.buyers} segments={data.segments ?? []} base={base} open={openSeg} setOpen={setOpenSeg} />
      ) : data.duplicates.length === 0 ? (
        <p className="rounded-2xl border bg-card p-4 text-sm text-muted-foreground">No likely duplicates found.</p>
      ) : (
        <div className="flex flex-col gap-2">
          <p className="text-xs text-muted-foreground">These look like the same buyer saved more than once. Open each to check; nothing is merged automatically.</p>
          {data.duplicates.map((d, i) => (
            <div key={i} className="rounded-2xl border bg-card p-3 text-sm">
              <div className="mb-1 text-xs font-semibold">{d.reason}</div>
              {d.contacts.map((c) => (
                <Link key={c.id} href={`${base}/${c.id}`} className="block truncate border-t py-1 text-xs text-primary">
                  {[c.name, c.phone, c.email].filter(Boolean).join(" · ")}
                </Link>
              ))}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

function csvCell(v: unknown) {
  const t = v == null ? "" : String(v);
  return /[",\n]/.test(t) ? `"${t.replace(/"/g, '""')}"` : t;
}

function Segments({ buyers, segments, base, open, setOpen }: { buyers: Buyer[]; segments: Segment[]; base: string; open: string | null; setOpen: (k: string | null) => void }) {
  const byId = useMemo(() => new Map(buyers.map((b) => [b.contact_id, b])), [buyers]);
  const download = (s: Segment) => {
    const rows = [["Name", "Phone", "Country", "Orders", "Value USD", "Last order"]];
    for (const id of s.contact_ids) {
      const b = byId.get(id);
      if (b) rows.push([b.name ?? "", b.phone ?? "", b.country ?? "", String(b.orders), String(b.value_usd), b.last_order_at?.slice(0, 10) ?? ""]);
    }
    const blob = new Blob([rows.map((r) => r.map(csvCell).join(",")).join("\n")], { type: "text/csv" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = `segment-${s.key.replace(/[^a-z0-9]+/gi, "-")}.csv`;
    a.click();
    URL.revokeObjectURL(a.href);
  };
  if (!segments.length) return <p className="rounded-2xl border bg-card p-4 text-sm text-muted-foreground">No segments yet.</p>;
  return (
    <div className="flex flex-col gap-2">
      <p className="text-xs text-muted-foreground">Ready-made groups of buyers. Open one to see who is in it, or download it as a list. Nothing is sent to anyone from here.</p>
      {segments.map((s) => (
        <div key={s.key} className="rounded-2xl border bg-card p-3 text-sm">
          <div className="flex items-center gap-2">
            <button onClick={() => setOpen(open === s.key ? null : s.key)} className="min-w-0 flex-1 text-left">
              <div className="font-semibold">{s.label} <span className="text-muted-foreground">({s.contact_ids.length})</span></div>
              <div className="truncate text-xs text-muted-foreground">{s.hint}</div>
            </button>
            {s.contact_ids.length > 0 && (
              <button onClick={() => download(s)} className="h-8 rounded-full border px-3 text-xs font-semibold">CSV</button>
            )}
          </div>
          {open === s.key && (
            <ul className="mt-2 flex flex-col">
              {s.contact_ids.slice(0, 100).map((id) => {
                const b = byId.get(id);
                return (
                  <li key={id}>
                    <Link href={`${base}/${id}`} className="block truncate border-t py-1 text-xs text-primary">
                      {[b?.name, b?.phone, b?.country].filter(Boolean).join(" · ") || "Buyer"}
                    </Link>
                  </li>
                );
              })}
              {s.contact_ids.length > 100 && <li className="border-t py-1 text-xs text-muted-foreground">and {s.contact_ids.length - 100} more in the CSV</li>}
            </ul>
          )}
        </div>
      ))}
    </div>
  );
}

interface Profile {
  contact: { id: string; name: string | null; phone: string | null; email: string | null; company: string | null; created_at: string };
  summary: Buyer;
  conversations: { id: string; status: string; last_message_text: string | null; last_message_at: string | null }[];
  leads: { id: string; source: string; status: string; score: string; interest: string | null; created_at: string }[];
  quotes: { id: string; status: string; total_usd: number; created_at: string; paid_at: string | null; source: string; carrier: string | null; tracking_number: string | null }[];
  invoices: { id: string; number: string; kind: string; status: string; currency: string; total: number; issued_on: string }[];
  store_orders: { id: string; number?: string | null; currency: string | null; total: number | null; payment_status: string | null; ordered_at: string | null; items: { name: string; qty: number }[] }[];
  receipts: { id: string; entry_date: string; amount: number; currency: string; brc_status: string | null }[];
  tasks: { id: string; title: string; due_at: string | null; done_at: string | null }[];
  resellers: { id: string; name: string; company: string | null; kind: string; reorder_days: number | null; last_order_on: string | null }[];
}

export function BuyerProfile({ id, chatHref = (c: string) => `/inbox?c=${c}`, invoiceHref = (i: string) => `/invoices/${i}` }: { id: string; chatHref?: (c: string) => string; invoiceHref?: (i: string) => string }) {
  const [p, setP] = useState<Profile | null>(null);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    api<Profile>(`/api/buyers/${id}`)
      .then(setP)
      .catch((e) => setError(e instanceof Error ? e.message : String(e)));
  }, [id]);
  if (error) return <p className="p-4 text-sm text-destructive">{error}</p>;
  if (!p) return <Loader2 className="mx-auto mt-6 size-5 animate-spin text-muted-foreground" />;
  const c = p.contact;
  const timeline = [
    ...p.quotes.map((x) => ({ at: x.paid_at ?? x.created_at, text: `Quote $${Number(x.total_usd).toFixed(2)} · ${x.status}${x.source === "bot" ? " · by bot" : ""}${x.tracking_number ? ` · ${x.carrier?.toUpperCase()} ${x.tracking_number}` : ""}` })),
    ...p.invoices.map((x) => ({ at: x.issued_on, text: `${x.kind === "proforma" ? "Proforma" : "Invoice"} ${x.number} · ${x.currency} ${Number(x.total).toFixed(2)} · ${x.status}`, href: invoiceHref(x.id) })),
    ...p.store_orders.map((x) => ({ at: x.ordered_at ?? "", text: `Store order #${x.number ?? ""} · ${x.currency ?? ""} ${Number(x.total ?? 0).toFixed(2)} · ${(x.payment_status ?? "").toLowerCase()}` })),
    ...p.receipts.map((x) => ({ at: x.entry_date, text: `Payment received ${x.currency} ${Number(x.amount).toFixed(2)}${x.brc_status === "pending" ? " · e-BRC pending" : ""}` })),
    ...p.leads.map((x) => ({ at: x.created_at, text: `Lead from ${x.source} · ${x.status} · ${x.score}${x.interest ? ` · ${x.interest.slice(0, 80)}` : ""}` })),
  ]
    .filter((t) => t.at)
    .sort((a, b) => b.at.localeCompare(a.at));
  return (
    <div className="flex flex-col gap-3">
      <div className="rounded-2xl border bg-card p-4">
        <div className="flex items-center gap-2">
          <span className={cn("flex size-8 items-center justify-center rounded-full text-xs font-bold", SCORE_CLS[p.summary.score])}>{p.summary.score === "lead" ? "–" : p.summary.score}</span>
          <div className="min-w-0">
            <div className="truncate text-lg font-semibold">{c.name || c.phone}</div>
            <div className="truncate text-xs text-muted-foreground">{[c.company, c.phone, c.email, p.summary.country].filter(Boolean).join(" · ")}</div>
          </div>
        </div>
        <div className="mt-3 grid grid-cols-3 gap-2 text-center">
          <div>
            <div className="text-lg font-bold">{p.summary.orders}</div>
            <div className="text-[11px] text-muted-foreground">orders</div>
          </div>
          <div>
            <div className="text-lg font-bold">{usd(p.summary.value_usd)}</div>
            <div className="text-[11px] text-muted-foreground">bought (USD)</div>
          </div>
          <div>
            <div className="text-lg font-bold">{p.summary.last_order_at?.slice(0, 10) ?? "–"}</div>
            <div className="text-[11px] text-muted-foreground">last order</div>
          </div>
        </div>
        <div className="mt-3 flex flex-wrap gap-2">
          {p.conversations[0] && (
            <Link href={chatHref(p.conversations[0].id)} className="h-9 rounded-xl bg-primary px-3 text-sm font-semibold leading-9 text-primary-foreground">
              Open chat
            </Link>
          )}
          {p.resellers[0] && <span className="h-9 rounded-xl border px-3 text-sm leading-9">Reseller{p.resellers[0].reorder_days ? ` · reorders every ${p.resellers[0].reorder_days} days` : ""}</span>}
        </div>
      </div>
      <PortalLink contactId={c.id} />
      {p.tasks.filter((t) => !t.done_at).length > 0 && (
        <div className="rounded-2xl border bg-card p-3">
          <div className="mb-1 text-xs font-semibold">Open tasks</div>
          {p.tasks.filter((t) => !t.done_at).map((t) => (
            <div key={t.id} className="border-t py-1 text-sm">
              {t.title}
              {t.due_at ? <span className="text-xs text-muted-foreground"> · {t.due_at.slice(0, 10)}</span> : null}
            </div>
          ))}
        </div>
      )}
      <div className="rounded-2xl border bg-card p-3">
        <div className="mb-1 text-xs font-semibold">History</div>
        {timeline.length === 0 ? (
          <p className="text-sm text-muted-foreground">No quotes, orders or invoices yet.</p>
        ) : (
          timeline.slice(0, 200).map((t, i) => (
            <div key={i} className="flex gap-2 border-t py-1.5 text-sm">
              <span className="w-24 flex-none text-xs text-muted-foreground">{t.at.slice(0, 10)}</span>
              {"href" in t && t.href ? (
                <Link href={t.href} className="text-primary">
                  {t.text}
                </Link>
              ) : (
                <span>{t.text}</span>
              )}
            </div>
          ))
        )}
      </div>
    </div>
  );
}

/** The buyer's private page: orders, payment links, tracking and invoices. */
function PortalLink({ contactId }: { contactId: string }) {
  const [link, setLink] = useState<{ token: string; enabled: boolean } | null | undefined>(undefined);
  const [busy, setBusy] = useState(false);
  const [origin, setOrigin] = useState<string | null>(null);
  const load = useCallback(async () => {
    try {
      fetch("/api/site/buyer-origin").then((r) => r.json()).then((o) => setOrigin(o?.origin ?? null)).catch(() => {});
      setLink((await api<{ link: { token: string; enabled: boolean } | null }>(`/api/buyers/${contactId}/portal`)).link);
    } catch {
      setLink(null);
    }
  }, [contactId]);
  useEffect(() => {
    void load();
  }, [load]);
  const run = async (method: "POST" | "PATCH", body?: unknown, ok?: string) => {
    setBusy(true);
    try {
      const res = await fetch(`/api/buyers/${contactId}/portal`, { method, headers: { "Content-Type": "application/json" }, body: body ? JSON.stringify(body) : undefined });
      const b = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(b?.error ?? "Could not update the link.");
      if (ok) toast.success(ok);
      await load();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  };
  if (link === undefined) return null;
  const url = link && typeof window !== "undefined" ? `${origin ?? window.location.origin}/p/${link.token}` : "";
  return (
    <div className="rounded-2xl border bg-card p-3 text-sm">
      <div className="mb-1 text-xs font-semibold">Buyer page</div>
      <p className="text-xs text-muted-foreground">A private page for this buyer with their orders, payment links, tracking and invoices. Only people with the link can open it.</p>
      {!link ? (
        <button disabled={busy} onClick={() => run("POST", undefined, "Link made. Copy it to send to the buyer.")} className="mt-2 h-9 rounded-xl border px-3 text-xs font-semibold">
          Make a buyer page link
        </button>
      ) : (
        <div className="mt-2 flex flex-col gap-1.5">
          <div className="flex gap-2">
            <input readOnly value={link.enabled ? url : "Turned off"} aria-label="Buyer page link" className="h-9 w-full rounded-xl border bg-background px-3 text-xs" />
            {link.enabled && (
              <button
                aria-label="Copy link"
                onClick={() => navigator.clipboard.writeText(url).then(() => toast.success("Copied"), () => toast.error("Could not copy"))}
                className="flex size-9 flex-none items-center justify-center rounded-xl border"
              >
                <Copy className="size-4" />
              </button>
            )}
          </div>
          <div className="flex gap-1.5">
            <button disabled={busy} onClick={() => run("PATCH", { enabled: !link.enabled }, link.enabled ? "Turned off" : "Turned on")} className="h-8 flex-1 rounded-full border text-xs font-semibold">
              {link.enabled ? "Turn off" : "Turn on"}
            </button>
            <button disabled={busy} onClick={() => run("POST", undefined, "New link made. The old one no longer works.")} className="h-8 flex-1 rounded-full border text-xs font-semibold">
              Change address
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
