"use client";

// Agentic Mail: AI agents that work a mailbox, and the Review queue where the
// team checks their replies before they go out.

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { Bot, Check, Clock, Loader2, Pencil, Plus, Send, ShieldCheck, Sparkles, Trash2, X, Zap } from "lucide-react";
import { toast } from "sonner";

interface BoxLite { id: string; address: string }
interface Rules { knownOnly: boolean; allowDomains: string[]; reviewWords: string[]; ignore: string[]; maxPerDay: number; hoursFrom: number; hoursTo: number; timeZone: string; minConfidence: number; autoCategories: string[] }
interface Agent { id: string; mail_account_id: string; name: string; role: string; tone: string; mode: "review" | "auto"; from_name: string | null; rules: Rules; enabled: boolean }
interface Limits { agents: number; auto: boolean; plan: string }
interface Draft {
  id: string; mail_account_id: string; to_addrs: string[]; subject: string; body_text: string; status: string; reason: string | null; confidence: number | null; auto_sent: boolean; error: string | null; created_at: string;
  mail_agents: { name: string } | null;
  mail_messages: { from_name: string | null; from_addr: string | null; subject: string | null; snippet: string | null; ai_category: string | null; ai_priority: string | null; ai_summary: string | null } | null;
}

const CATS = ["lead", "order", "support", "quote", "invoice", "partner", "newsletter", "other"];
export const CAT_STYLE: Record<string, string> = {
  lead: "bg-emerald-500/10 text-emerald-700", order: "bg-sky-500/10 text-sky-700", support: "bg-amber-500/10 text-amber-700", quote: "bg-violet-500/10 text-violet-700",
  invoice: "bg-indigo-500/10 text-indigo-700", partner: "bg-fuchsia-500/10 text-fuchsia-700", newsletter: "bg-zinc-500/10 text-zinc-600", other: "bg-zinc-500/10 text-zinc-600",
};
const TONES = [["friendly", "Friendly"], ["formal", "Formal"], ["short", "Short"], ["warm", "Warm"], ["sales", "Sales"]] as const;
const TEMPLATES = [
  { name: "Sales rep", role: "Answer new enquiries and price requests. Thank them, answer from what you know about our products, ask one question to understand their need (quantity, country, timeline), and invite them to place an order or book a call. Never quote prices you are not given." },
  { name: "Support desk", role: "Help customers with questions about their orders, delivery and products. Be calm and clear. If something needs checking (an order status, a refund), say a team member will confirm within one working day." },
  { name: "Order desk", role: "Reply to order confirmations, payment and shipping questions. Confirm what they asked, list the next steps, and keep it short." },
];
const ago = (iso: string) => {
  const s = (Date.now() - Date.parse(iso)) / 1000;
  return s < 60 ? "now" : s < 3600 ? `${Math.floor(s / 60)}m` : s < 86400 ? `${Math.floor(s / 3600)}h` : `${Math.floor(s / 86400)}d`;
};

function Toggle({ on, onChange, label, disabled }: { on: boolean; onChange: (v: boolean) => void; label: string; disabled?: boolean }) {
  return (
    <button type="button" role="switch" aria-checked={on} aria-label={label} disabled={disabled} onClick={() => onChange(!on)}
      className={`relative h-6 w-11 shrink-0 rounded-full transition ${on ? "bg-primary" : "bg-muted-foreground/30"} disabled:opacity-40`}>
      <span className={`absolute top-0.5 size-5 rounded-full bg-white shadow transition ${on ? "left-[22px]" : "left-0.5"}`} />
    </button>
  );
}

function Editor({ boxes, agent, limits, defaults, onClose, onSaved }: { boxes: BoxLite[]; agent: Agent | null; limits: Limits; defaults: Rules; onClose: () => void; onSaved: () => void }) {
  const [a, setA] = useState<Omit<Agent, "id" | "enabled">>(agent ?? { mail_account_id: boxes[0]?.id ?? "", name: "Ava", role: TEMPLATES[0].role, tone: "friendly", mode: "review", from_name: "", rules: defaults });
  const [r, setR] = useState<Rules>({ ...defaults, ...(agent?.rules ?? {}) });
  const [busy, setBusy] = useState(false);
  const inp = "h-10 w-full rounded-xl border bg-background px-3 text-sm";
  const list = (v: string[]) => v.join(", ");
  const split = (s: string) => s.split(/[,\n]+/).map((x) => x.trim()).filter(Boolean);
  async function save() {
    setBusy(true);
    const r2 = await fetch("/api/mail/agents", { method: agent ? "PATCH" : "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ ...(agent ? { id: agent.id } : {}), ...a, rules: r }) });
    const d = await r2.json().catch(() => ({}));
    setBusy(false);
    if (!r2.ok) { toast.error(d.error || "Could not save"); return; }
    toast.success(agent ? "Agent saved" : "Agent is on. It works new mail from now on.");
    onSaved();
  }
  async function remove() {
    if (!agent || !window.confirm(`Delete ${agent.name}? Its past drafts stay in Review history.`)) return;
    const r2 = await fetch(`/api/mail/agents?id=${agent.id}`, { method: "DELETE" });
    if (r2.ok) { toast.success("Deleted"); onSaved(); } else toast.error("Could not delete");
  }
  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/50 sm:items-center sm:p-6" role="dialog" aria-modal="true" aria-label="Mail agent" onClick={onClose}>
      <div className="flex max-h-[94vh] w-full max-w-3xl flex-col overflow-hidden rounded-t-3xl bg-card sm:rounded-3xl" onClick={(e) => e.stopPropagation()}>
        <div className="flex items-center gap-3 bg-gradient-to-r from-indigo-600 to-violet-600 px-5 py-4 text-white">
          <span className="grid size-10 place-items-center rounded-2xl bg-gradient-to-br from-[#4f46e5] to-[#7c3aed]"><Bot className="size-5" /></span>
          <div className="flex-1"><p className="text-[11px] uppercase tracking-[0.18em] text-muted-foreground dark:text-white/60">Mail agent</p><h2 className="text-lg font-semibold">{agent ? `Edit ${agent.name}` : "New mail agent"}</h2></div>
          <button type="button" aria-label="Close" onClick={onClose} className="rounded-lg p-2 hover:bg-white/10"><X className="size-4" /></button>
        </div>
        <div className="flex-1 space-y-5 overflow-y-auto p-5">
          <div className="grid gap-3 sm:grid-cols-2">
            <label className="flex flex-col gap-1 text-sm">Agent name<input className={inp} value={a.name} onChange={(e) => setA({ ...a, name: e.target.value })} maxLength={60} /></label>
            <label className="flex flex-col gap-1 text-sm">Works on mailbox<select className={inp} value={a.mail_account_id} disabled={!!agent} onChange={(e) => setA({ ...a, mail_account_id: e.target.value })}>{boxes.map((b) => <option key={b.id} value={b.id}>{b.address}</option>)}</select></label>
          </div>
          <div>
            <div className="mb-1 flex items-center gap-2"><span className="flex-1 text-sm">What it does</span>{TEMPLATES.map((t) => <button key={t.name} type="button" onClick={() => setA({ ...a, role: t.role })} className="rounded-full bg-muted px-2.5 py-1 text-[11px] hover:bg-primary/10">{t.name}</button>)}</div>
            <textarea className="min-h-28 w-full rounded-xl border bg-background p-3 text-sm leading-relaxed" value={a.role} onChange={(e) => setA({ ...a, role: e.target.value })} maxLength={4000} aria-label="What it does" />
            <p className="mt-1 text-xs text-muted-foreground">Add facts it may use: products, policies, delivery times. It never makes up prices or promises. Your AI business profile (Settings → AI) is used too.</p>
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            <div><p className="mb-1.5 text-sm">Tone</p><div className="flex flex-wrap gap-1.5">{TONES.map(([k, l]) => <button key={k} type="button" aria-pressed={a.tone === k} onClick={() => setA({ ...a, tone: k })} className={`rounded-full px-3 py-1.5 text-xs ${a.tone === k ? "bg-foreground text-background" : "bg-muted"}`}>{l}</button>)}</div></div>
            <label className="flex flex-col gap-1 text-sm">Sends as (name)<input className={inp} value={a.from_name ?? ""} onChange={(e) => setA({ ...a, from_name: e.target.value })} placeholder={`${a.name || "Ava"} from your company`} maxLength={120} /></label>
          </div>
          <div>
            <p className="mb-2 text-sm">How it works</p>
            <div className="grid gap-2 sm:grid-cols-2">
              <button type="button" aria-pressed={a.mode === "review"} onClick={() => setA({ ...a, mode: "review" })} className={`rounded-2xl border p-4 text-left transition ${a.mode === "review" ? "border-primary bg-primary/5 ring-2 ring-primary/20" : "hover:bg-muted"}`}>
                <span className="flex items-center gap-2 font-semibold"><ShieldCheck className="size-4 text-primary" /> Review first</span>
                <span className="mt-1 block text-xs text-muted-foreground">Writes every reply; your team checks it in Review and sends with one tap.</span>
              </button>
              <button type="button" aria-pressed={a.mode === "auto"} disabled={!limits.auto} onClick={() => setA({ ...a, mode: "auto" })} className={`rounded-2xl border p-4 text-left transition disabled:opacity-60 ${a.mode === "auto" ? "border-primary bg-primary/5 ring-2 ring-primary/20" : "hover:bg-muted"}`}>
                <span className="flex items-center gap-2 font-semibold"><Zap className="size-4 text-amber-500" /> Sends on its own {!limits.auto && <span className="rounded-full bg-amber-500/15 px-2 py-0.5 text-[10px] text-amber-700">Growth & Pro</span>}</span>
                <span className="mt-1 block text-xs text-muted-foreground">Sends only when every rule below passes. Anything else waits in Review.</span>
              </button>
            </div>
          </div>
          <div className={`space-y-4 rounded-2xl border p-4 ${a.mode === "auto" ? "" : "opacity-60"}`}>
            <p className="flex items-center gap-2 text-sm font-semibold"><ShieldCheck className="size-4" /> Rules for sending on its own</p>
            <div className="grid gap-4 sm:grid-cols-2">
              <label className="flex flex-col gap-1 text-sm">Sure enough to send: <b>{Math.round(r.minConfidence * 100)}%</b><input type="range" min={50} max={100} step={5} value={Math.round(r.minConfidence * 100)} onChange={(e) => setR({ ...r, minConfidence: Number(e.target.value) / 100 })} /></label>
              <label className="flex flex-col gap-1 text-sm">Most it sends a day<input type="number" min={0} max={500} className={inp} value={r.maxPerDay} onChange={(e) => setR({ ...r, maxPerDay: Number(e.target.value) })} /></label>
              <div className="flex flex-col gap-1 text-sm">Sending hours<div className="flex items-center gap-2"><input type="number" min={0} max={23} aria-label="From hour" className={inp} value={r.hoursFrom} onChange={(e) => setR({ ...r, hoursFrom: Number(e.target.value) })} /><span>to</span><input type="number" min={1} max={24} aria-label="To hour" className={inp} value={r.hoursTo} onChange={(e) => setR({ ...r, hoursTo: Number(e.target.value) })} /></div></div>
              <label className="flex flex-col gap-1 text-sm">Time zone<input className={inp} value={r.timeZone} onChange={(e) => setR({ ...r, timeZone: e.target.value })} placeholder="Asia/Kolkata" /></label>
            </div>
            <div><p className="mb-1.5 text-sm">May answer on its own</p><div className="flex flex-wrap gap-1.5">{CATS.map((c) => { const on = r.autoCategories.includes(c); return <button key={c} type="button" aria-pressed={on} onClick={() => setR({ ...r, autoCategories: on ? r.autoCategories.filter((x) => x !== c) : [...r.autoCategories, c] })} className={`rounded-full px-3 py-1 text-xs capitalize ${on ? CAT_STYLE[c] + " ring-1 ring-current" : "bg-muted text-muted-foreground"}`}>{on && <Check className="mr-1 inline size-3" />}{c}</button>; })}</div></div>
            <label className="flex items-center gap-3 text-sm"><Toggle on={r.knownOnly} onChange={(v) => setR({ ...r, knownOnly: v })} label="Only people in Contacts" /> Only to people already in Contacts</label>
            <label className="flex flex-col gap-1 text-sm">Always check myself when it mentions<input className={inp} value={list(r.reviewWords)} onChange={(e) => setR({ ...r, reviewWords: split(e.target.value) })} placeholder="refund, complaint, discount" /></label>
            <label className="flex flex-col gap-1 text-sm">Only these domains (empty: anyone)<input className={inp} value={list(r.allowDomains)} onChange={(e) => setR({ ...r, allowDomains: split(e.target.value) })} placeholder="bigbuyer.com, partner.co" /></label>
          </div>
          <label className="flex flex-col gap-1 text-sm">Never touch mail from<input className={inp} value={list(r.ignore)} onChange={(e) => setR({ ...r, ignore: split(e.target.value) })} placeholder="boss@yourcompany.com, bank.com" /><span className="text-xs text-muted-foreground">No-reply senders, bounces and newsletters are skipped already.</span></label>
        </div>
        <div className="flex items-center gap-2 border-t p-4">
          {agent && <button type="button" onClick={() => void remove()} className="flex h-10 items-center gap-1.5 rounded-xl px-3 text-sm text-red-600 hover:bg-red-500/10"><Trash2 className="size-4" /> Delete</button>}
          <span className="flex-1" />
          <button type="button" onClick={onClose} className="h-10 rounded-xl px-4 text-sm hover:bg-muted">Cancel</button>
          <button type="button" onClick={() => void save()} disabled={busy || !a.name.trim() || !a.mail_account_id} className="flex h-10 items-center gap-2 rounded-xl bg-primary px-5 text-sm font-semibold text-primary-foreground disabled:opacity-50">{busy && <Loader2 className="size-4 animate-spin" />}{agent ? "Save" : "Turn on agent"}</button>
        </div>
      </div>
    </div>
  );
}

export function AgentsView({ boxes }: { boxes: BoxLite[] }) {
  const [d, setD] = useState<{ agents: Agent[]; limits: Limits; ai: boolean; stats: Record<string, { sent: number; review: number }>; defaults: Rules; missing?: boolean } | null>(null);
  const [edit, setEdit] = useState<Agent | "new" | null>(null);
  const load = useCallback(async () => {
    const r = await fetch("/api/mail/agents").then((x) => x.json()).catch(() => null);
    setD(r);
  }, []);
  // eslint-disable-next-line react-hooks/set-state-in-effect -- load once
  useEffect(() => { void load(); }, [load]);
  async function toggle(a: Agent, on: boolean) {
    const r = await fetch("/api/mail/agents", { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ id: a.id, enabled: on }) });
    const j = await r.json().catch(() => ({}));
    if (!r.ok) { toast.error(j.error || "Could not change"); return; }
    void load();
  }
  if (!d) return <div className="p-6"><Loader2 className="size-5 animate-spin" /></div>;
  if (d.missing) return <div className="p-6 text-sm text-muted-foreground">Mail agents need migration 112. Run it in Supabase, then refresh.</div>;
  const box = (id: string) => boxes.find((b) => b.id === id)?.address ?? "mailbox";
  const full = d.agents.length >= d.limits.agents;
  return (
    <div className="mx-auto w-full max-w-4xl space-y-5 p-4 sm:p-6">
      <div className="relative overflow-hidden rounded-3xl border bg-card/70 p-7 text-foreground shadow-sm backdrop-blur dark:bg-[#140f22] dark:text-white">
        <div className="pointer-events-none absolute -right-16 -top-20 size-72 rounded-full bg-violet-300/35 blur-3xl dark:bg-[#4f46e5]/40" />
        <div className="pointer-events-none absolute -bottom-24 left-10 size-60 rounded-full bg-pink-200/40 blur-3xl dark:bg-[#7c3aed]/25" />
        <p className="relative flex items-center gap-2 text-xs uppercase tracking-[0.2em] text-muted-foreground dark:text-white/60"><Sparkles className="size-3.5" /> Agentic Mail</p>
        <h1 className="relative mt-2 font-display text-4xl leading-tight sm:text-5xl">Agents that answer <span className="text-brand-hero">your email</span></h1>
        <p className="relative mt-3 max-w-2xl text-sm text-muted-foreground dark:text-white/70">Each agent works one mailbox: it sorts new mail, writes replies in your voice, and leaves them for review, or sends them itself when every rule you set allows it.</p>
        <div className="relative mt-5 flex flex-wrap items-center gap-2 text-xs">
          <span className="rounded-full border bg-card px-3 dark:border-transparent dark:bg-white/10 py-1.5">{d.limits.plan} plan · {d.agents.length}/{d.limits.agents} agents</span>
          <span className="rounded-full border bg-card px-3 dark:border-transparent dark:bg-white/10 py-1.5">{d.limits.auto ? "Can send on their own" : "Review first (upgrade to let them send)"}</span>
          <button type="button" disabled={full || boxes.length === 0} onClick={() => setEdit("new")} className="ml-auto flex h-10 items-center gap-2 rounded-2xl bg-gradient-to-r from-indigo-600 to-violet-600 px-4 text-sm font-semibold text-white shadow-lg shadow-indigo-500/25 disabled:opacity-50"><Plus className="size-4" /> New agent</button>
        </div>
      </div>
      {!d.ai && <div className="flex items-center gap-3 rounded-2xl border border-amber-500/30 bg-amber-500/10 p-4 text-sm"><Sparkles className="size-4 shrink-0 text-amber-600" /><span className="flex-1">Agents use your AI key. Set up AI first.</span><Link href="/settings?tab=ai" className="rounded-xl bg-foreground px-3 py-1.5 text-xs font-semibold text-background">Settings → AI</Link></div>}
      {d.agents.length === 0 ? (
        <div className="grid gap-3 sm:grid-cols-3">
          {[["Sorts every email", "Lead, order, support, invoice… with a priority and a one-line summary."], ["Writes the reply", "In your tone and language, from what you tell it. Never invents prices."], ["You stay in control", "Review first, or send on its own within confidence, hours, daily limits and keywords."]].map(([t, s]) => (
            <div key={t} className="rounded-3xl border bg-card p-5"><p className="font-semibold">{t}</p><p className="mt-1 text-sm text-muted-foreground">{s}</p></div>
          ))}
        </div>
      ) : (
        <div className="grid gap-3 sm:grid-cols-2">
          {d.agents.map((a) => {
            const st = d.stats[a.id] ?? { sent: 0, review: 0 };
            return (
              <div key={a.id} className="rounded-3xl border bg-card p-5 shadow-[var(--shadow-card)]">
                <div className="flex items-start gap-3">
                  <span className="grid size-11 place-items-center rounded-2xl bg-gradient-to-br from-[#4f46e5] to-[#7c3aed] text-white"><Bot className="size-5" /></span>
                  <div className="min-w-0 flex-1"><p className="font-semibold">{a.name}</p><p className="truncate text-xs text-muted-foreground">{box(a.mail_account_id)}</p></div>
                  <Toggle on={a.enabled} onChange={(v) => void toggle(a, v)} label={`${a.name} on`} />
                </div>
                <div className="mt-3 flex flex-wrap gap-1.5 text-[11px]">
                  {a.mode === "auto" ? <span className="flex items-center gap-1 rounded-full bg-amber-500/15 px-2 py-1 text-amber-700"><Zap className="size-3" /> Sends on its own</span> : <span className="flex items-center gap-1 rounded-full bg-primary/10 px-2 py-1 text-primary"><ShieldCheck className="size-3" /> Review first</span>}
                  <span className="rounded-full bg-muted px-2 py-1 capitalize">{a.tone}</span>
                  {a.mode === "auto" && <span className="rounded-full bg-muted px-2 py-1">{Math.round(a.rules.minConfidence * 100)}% sure · {a.rules.maxPerDay}/day · {a.rules.hoursFrom}–{a.rules.hoursTo}h</span>}
                </div>
                <p className="mt-3 line-clamp-2 text-sm text-muted-foreground">{a.role || "Answers customer emails."}</p>
                <div className="mt-4 flex items-center gap-4 border-t pt-3 text-xs text-muted-foreground">
                  <span><b className="text-foreground">{st.sent}</b> sent today</span><span><b className="text-foreground">{st.review}</b> waiting review</span>
                  <button type="button" onClick={() => setEdit(a)} className="ml-auto flex items-center gap-1 rounded-lg px-2 py-1 text-foreground hover:bg-muted"><Pencil className="size-3.5" /> Edit</button>
                </div>
              </div>
            );
          })}
        </div>
      )}
      <p className="text-xs text-muted-foreground">Agents check new mail every few minutes, and when you press refresh. Mail that arrived before an agent was turned on is left alone.</p>
      {edit && <Editor boxes={boxes} agent={edit === "new" ? null : edit} limits={d.limits} defaults={d.defaults} onClose={() => setEdit(null)} onSaved={() => { setEdit(null); void load(); }} />}
    </div>
  );
}

export function ReviewView({ onCount }: { onCount: (n: number) => void }) {
  const [tab, setTab] = useState<"pending" | "sent">("pending");
  const [drafts, setDrafts] = useState<Draft[] | null>(null);
  const [edits, setEdits] = useState<Record<string, { subject: string; text: string }>>({});
  const [busy, setBusy] = useState<string | null>(null);
  const [missing, setMissing] = useState(false);
  const load = useCallback(async () => {
    const r = await fetch(`/api/mail/drafts?status=${tab}`).then((x) => x.json()).catch(() => ({ drafts: [] }));
    setMissing(!!r.missing);
    setDrafts(r.drafts ?? []);
    if (typeof r.pending === "number") onCount(r.pending);
  }, [tab, onCount]);
  // eslint-disable-next-line react-hooks/set-state-in-effect -- load on tab change
  useEffect(() => { void load(); }, [load]);
  async function act(d: Draft, action: "send" | "discard" | "save") {
    setBusy(d.id + action);
    const e = edits[d.id];
    const r = await fetch("/api/mail/drafts", { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ id: d.id, action, ...(e ? { subject: e.subject, text: e.text } : {}) }) });
    const j = await r.json().catch(() => ({}));
    setBusy(null);
    if (!r.ok) { toast.error(j.error || "Could not do that"); return; }
    toast.success(action === "send" ? "Sent" : action === "discard" ? "Discarded" : "Saved");
    void load();
  }
  if (missing) return <div className="p-6 text-sm text-muted-foreground">Review needs migration 112. Run it in Supabase, then refresh.</div>;
  return (
    <div className="mx-auto w-full max-w-3xl space-y-4 p-4 sm:p-6">
      <div className="flex items-end gap-3">
        <div className="flex-1"><p className="text-xs uppercase tracking-[0.2em] text-muted-foreground">Agentic Mail</p><h1 className="font-display text-4xl">Review</h1></div>
        <div className="flex rounded-full bg-muted p-1 text-xs">{(["pending", "sent"] as const).map((t) => <button key={t} type="button" aria-pressed={tab === t} onClick={() => setTab(t)} className={`rounded-full px-3 py-1.5 ${tab === t ? "bg-card font-semibold shadow" : ""}`}>{t === "pending" ? "Waiting" : "Sent by agents"}</button>)}</div>
      </div>
      {drafts === null && <Loader2 className="size-5 animate-spin" />}
      {drafts?.length === 0 && <div className="rounded-3xl border bg-card p-10 text-center text-sm text-muted-foreground"><Check className="mx-auto mb-2 size-8 text-emerald-500" />{tab === "pending" ? "All caught up. Replies your agents write show up here." : "Nothing sent by agents yet."}</div>}
      {drafts?.map((d) => {
        const m = d.mail_messages;
        const e = edits[d.id] ?? { subject: d.subject, text: d.body_text };
        const conf = d.confidence == null ? null : Math.round(d.confidence * 100);
        return (
          <article key={d.id} className="overflow-hidden rounded-3xl border bg-card shadow-[var(--shadow-card)]">
            <div className="flex flex-wrap items-center gap-2 border-b bg-muted/40 px-5 py-3 text-xs">
              <span className="flex items-center gap-1.5 font-semibold"><Bot className="size-3.5 text-primary" />{d.mail_agents?.name ?? "Agent"}</span>
              {m?.ai_category && <span className={`rounded-full px-2 py-0.5 capitalize ${CAT_STYLE[m.ai_category] ?? CAT_STYLE.other}`}>{m.ai_category}</span>}
              {m?.ai_priority === "high" && <span className="rounded-full bg-red-500/10 px-2 py-0.5 text-red-600">High priority</span>}
              {conf != null && <span className="flex items-center gap-1.5"><span className="h-1.5 w-14 overflow-hidden rounded-full bg-muted"><span className={`block h-full ${conf >= 80 ? "bg-emerald-500" : conf >= 60 ? "bg-amber-500" : "bg-red-500"}`} style={{ width: `${conf}%` }} /></span>{conf}% sure</span>}
              <span className="ml-auto flex items-center gap-1 text-muted-foreground"><Clock className="size-3" />{ago(d.created_at)}</span>
            </div>
            <div className="p-5">
              <p className="text-sm"><b>{m?.from_name || m?.from_addr || d.to_addrs[0]}</b> <span className="text-muted-foreground">· {m?.subject}</span></p>
              {m?.ai_summary && <p className="mt-1 flex items-start gap-1.5 text-sm text-muted-foreground"><Sparkles className="mt-0.5 size-3.5 shrink-0 text-primary" />{m.ai_summary}</p>}
              {d.reason && tab === "pending" && <p className="mt-2 rounded-xl bg-amber-500/10 px-3 py-2 text-xs text-amber-800">Why it waits: {d.reason}</p>}
              {d.error && <p className="mt-2 rounded-xl bg-red-500/10 px-3 py-2 text-xs text-red-700">{d.error}</p>}
              {tab === "pending" ? (
                <>
                  <input aria-label="Subject" className="mt-3 h-10 w-full rounded-xl border bg-background px-3 text-sm" value={e.subject} onChange={(ev) => setEdits({ ...edits, [d.id]: { ...e, subject: ev.target.value } })} />
                  <textarea aria-label="Reply" className="mt-2 min-h-40 w-full rounded-xl border bg-background p-3 text-sm leading-relaxed" value={e.text} onChange={(ev) => setEdits({ ...edits, [d.id]: { ...e, text: ev.target.value } })} />
                  <div className="mt-3 flex items-center gap-2">
                    <span className="flex-1 truncate text-xs text-muted-foreground">To {d.to_addrs.join(", ")}</span>
                    <button type="button" onClick={() => void act(d, "discard")} disabled={!!busy} className="h-10 rounded-xl px-3 text-sm text-muted-foreground hover:bg-muted">Discard</button>
                    {edits[d.id] && <button type="button" onClick={() => void act(d, "save")} disabled={!!busy} className="h-10 rounded-xl border px-3 text-sm">Save</button>}
                    <button type="button" onClick={() => void act(d, "send")} disabled={!!busy} className="flex h-10 items-center gap-2 rounded-xl bg-primary px-5 text-sm font-semibold text-primary-foreground">{busy === d.id + "send" ? <Loader2 className="size-4 animate-spin" /> : <Send className="size-4" />} Send</button>
                  </div>
                </>
              ) : <pre className="mt-3 whitespace-pre-wrap rounded-2xl bg-muted/50 p-4 font-sans text-sm leading-relaxed">{d.body_text}</pre>}
            </div>
          </article>
        );
      })}
    </div>
  );
}
