"use client";

// DNS records of a domain bought through OrchidBird, grouped by type like a
// registrar's own page, with what each type does and ready-made sets.

import { useCallback, useEffect, useState } from "react";
import { ChevronDown, HelpCircle, Loader2, Pencil, Plus, Trash2 } from "lucide-react";

interface Rec { id: number; type: string; host: string; answer: string; ttl: number; priority: number | null; store: boolean }
interface Preset { id: string; name: string; text: string }
interface Draft { id?: number; type: string; host: string; answer: string; ttl: number; priority: number }

const TYPES: { type: string; title: string; how: string; host: string; value: string }[] = [
  { type: "A", title: "A (Host)", how: "Points a name at a server's IPv4 address. Use it for the domain itself when a service gives you an IP address.", host: "@ for the domain itself, or a name like shop", value: "An IPv4 address, like 217.21.90.126" },
  { type: "ANAME", title: "ANAME (Domain alias)", how: "Like a CNAME, but allowed on the domain itself. Your store uses one so brand.com always follows OrchidBird's servers.", host: "@ for the domain itself", value: "A host name, like orchidbird.com" },
  { type: "CNAME", title: "CNAME (Aliases)", how: "Makes one name follow another host name, for example www → orchidbird.com. Not allowed on the domain itself (@).", host: "A name like www or shop", value: "A host name, like orchidbird.com" },
  { type: "MX", title: "MX (Mail Exchange)", how: "Tells the world which server receives email for this domain. The lowest priority number is tried first. Only add these for an email service you use.", host: "@ for you@yourdomain", value: "The mail server, like smtp.google.com" },
  { type: "TXT", title: "TXT (Text)", how: "Text that other services read: ownership checks (Google, Meta, OrchidBird), SPF, DKIM and DMARC that make your email trusted.", host: "@, or the name the service gives you (like _dmarc)", value: "The exact text the service gives you" },
  { type: "AAAA", title: "AAAA (IPv6 host)", how: "Like an A record, for an IPv6 address. Only needed when a service asks for it.", host: "@ or a name", value: "An IPv6 address" },
];
const TTLS = [[300, "5 minutes"], [1800, "30 minutes"], [3600, "1 hour"], [14400, "4 hours"], [86400, "1 day"]] as const;
const ttlText = (t: number) => TTLS.find(([v]) => v === t)?.[1] ?? `${t} s`;
const field = "h-10 w-full rounded-xl border bg-white px-3 text-sm focus:outline-none focus:ring-2 focus:ring-[#4f46e5]/40";

export function DomainDns({ domain }: { domain: string }) {
  const [recs, setRecs] = useState<Rec[] | null>(null);
  const [presets, setPresets] = useState<Preset[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [note, setNote] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [draft, setDraft] = useState<Draft | null>(null);
  const [help, setHelp] = useState(false);

  const load = useCallback(async () => {
    const r = await fetch(`/api/site/domains/dns?domain=${encodeURIComponent(domain)}`);
    const d = await r.json().catch(() => ({}));
    if (!r.ok) setError(d.error || "Could not load the records.");
    else {
      setError(null);
      setRecs(d.records ?? []);
      setPresets(d.presets ?? []);
    }
  }, [domain]);
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- load once
    void load();
  }, [load]);

  async function post(body: Record<string, unknown>, done: string) {
    setBusy(true);
    setNote(null);
    setError(null);
    const r = await fetch("/api/site/domains/dns", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ domain, ...body }) });
    const d = await r.json().catch(() => ({}));
    setBusy(false);
    if (!r.ok) {
      setError(d.error || "Could not save.");
      return false;
    }
    setNote(typeof d.added === "number" ? (d.added ? `${d.added} record${d.added === 1 ? "" : "s"} added. ${done}` : "Those records are already there.") : done);
    await load();
    return true;
  }

  async function save() {
    if (!draft) return;
    const record = { type: draft.type, host: draft.host, answer: draft.answer, ttl: draft.ttl, priority: draft.priority };
    const ok = await post(draft.id ? { action: "update", id: draft.id, record } : { action: "add", record }, "Saved. Changes reach the internet within the TTL, usually minutes.");
    if (ok) setDraft(null);
  }
  async function remove(r: Rec) {
    const name = r.host ? `${r.host}.${domain}` : domain;
    const warn = r.store ? `\n\nThis record opens your store on ${name}. Without it the store stops opening there.` : r.type === "MX" ? "\n\nEmail for this domain may stop arriving." : "";
    if (!confirm(`Delete the ${r.type} record for ${name} → ${r.answer}?${warn}\n\nThis can't be undone.`)) return;
    await post({ action: "delete", id: r.id }, "Deleted.");
  }

  const editor = (d: Draft) => (
    <div className="grid gap-2 rounded-2xl border bg-[#faf9fd] p-3 sm:grid-cols-[110px_1fr_1.4fr_120px_80px]">
      <select value={d.type} disabled={!!d.id} onChange={(e) => setDraft({ ...d, type: e.target.value })} className={field} aria-label="Type">
        {TYPES.map((t) => <option key={t.type} value={t.type}>{t.type}</option>)}
      </select>
      <input value={d.host} onChange={(e) => setDraft({ ...d, host: e.target.value })} placeholder="@ or www" aria-label="Host name" className={field} />
      <input value={d.answer} onChange={(e) => setDraft({ ...d, answer: e.target.value })} placeholder={TYPES.find((t) => t.type === d.type)?.value} aria-label="Value" className={field} />
      <select value={d.ttl} onChange={(e) => setDraft({ ...d, ttl: Number(e.target.value) })} className={field} aria-label="TTL">
        {TTLS.map(([v, t]) => <option key={v} value={v}>{t}</option>)}
      </select>
      {d.type === "MX" ? <input type="number" value={d.priority} onChange={(e) => setDraft({ ...d, priority: Number(e.target.value) })} aria-label="Priority" className={field} /> : <span />}
      <p className="text-xs text-[#6b6280] sm:col-span-5">Host: {TYPES.find((t) => t.type === d.type)?.host}. Value: {TYPES.find((t) => t.type === d.type)?.value}.</p>
      <div className="flex gap-2 sm:col-span-5">
        <button type="button" disabled={busy || !d.answer.trim()} onClick={() => void save()} className="min-h-9 rounded-xl bg-[#4f46e5] px-4 text-sm font-semibold text-white disabled:opacity-50">{busy ? "Saving…" : d.id ? "Save change" : "Add record"}</button>
        <button type="button" onClick={() => setDraft(null)} className="min-h-9 rounded-xl border px-4 text-sm">Cancel</button>
      </div>
    </div>
  );

  return (
    <div className="mt-3 flex w-full flex-col gap-4 rounded-2xl border bg-[#fcfbff] p-4">
      <div className="flex flex-wrap items-center gap-2">
        <h3 className="font-semibold">Manage DNS records · {domain}</h3>
        <span className="flex-1" />
        <button type="button" onClick={() => setHelp((h) => !h)} className="inline-flex min-h-9 items-center gap-1.5 rounded-xl border bg-white px-3 text-sm">
          <HelpCircle className="size-4" /> How it works <ChevronDown className={`size-4 transition ${help ? "rotate-180" : ""}`} />
        </button>
      </div>

      {help && (
        <div className="rounded-2xl bg-white p-4 text-sm leading-relaxed text-[#3d3550] ring-1 ring-[#ece8f6]">
          <p><b>DNS is your domain&apos;s address book.</b> When someone types {domain} or sends you email, the internet reads these records to find where to go.</p>
          <ul className="mt-2 list-disc space-y-1 pl-5">
            <li><b>Your store:</b> the ANAME on @ and the CNAME on www point your domain at OrchidBird. Keep them, or your store stops opening on {domain}.</li>
            <li><b>Email:</b> MX records say where email for you@{domain} is delivered. TXT records (SPF, DKIM, DMARC) prove your email is really from you.</li>
            <li><b>Other services</b> (Google, Meta, email tools) give you a record to paste here to prove you own the domain. Copy it exactly.</li>
            <li><b>Host</b> is the part before your domain: <code>@</code> means {domain} itself, <code>www</code> means www.{domain}.</li>
            <li><b>TTL</b> is how long the internet keeps the old answer. A change can take up to that long to show everywhere.</li>
          </ul>
          <p className="mt-2 text-[#6b6280]">Not sure? Ready-made sets below add the right records for you.</p>
        </div>
      )}

      {presets.length > 0 && (
        <div className="flex flex-wrap gap-2">
          {presets.map((p) => (
            <button key={p.id} type="button" disabled={busy || !recs} title={p.text} onClick={() => { if (confirm(`${p.name}\n\n${p.text}\n\nAdd these records to ${domain}?`)) void post({ action: "preset", preset: p.id }, p.text); }} className="min-h-9 rounded-xl border bg-white px-3 text-sm font-medium hover:border-[#4f46e5] disabled:opacity-50">
              + {p.name}
            </button>
          ))}
        </div>
      )}

      {error && <p role="alert" className="rounded-xl bg-amber-50 px-3 py-2 text-sm text-amber-900">{error}</p>}
      {note && <p role="status" className="rounded-xl bg-emerald-50 px-3 py-2 text-sm text-emerald-900">{note}</p>}
      {!recs && !error && <p className="flex items-center gap-2 text-sm text-[#6b6280]"><Loader2 className="size-4 animate-spin" /> Loading records…</p>}

      {recs && TYPES.map((t) => {
        const rows = recs.filter((r) => r.type === t.type);
        if (!rows.length && t.type === "AAAA") return null;
        return (
          <section key={t.type} className="rounded-2xl bg-white p-4 ring-1 ring-[#ece8f6]">
            <h4 className="font-semibold">{t.title}</h4>
            <p className="mt-0.5 text-xs text-[#6b6280]">{t.how}</p>
            {rows.length > 0 && (
              <div className="mt-3 overflow-x-auto">
                <table className="w-full text-left text-sm">
                  <thead className="text-xs text-[#6b6280]"><tr><th className="py-2 pr-3 font-medium">Host name</th><th className="py-2 pr-3 font-medium">Value</th>{t.type === "MX" && <th className="py-2 pr-3 font-medium">Priority</th>}<th className="py-2 pr-3 font-medium">TTL</th><th /></tr></thead>
                  <tbody>
                    {rows.map((r) => (
                      <tr key={r.id} className="border-t align-top">
                        <td className="py-2 pr-3 font-mono text-xs">{r.host ? `${r.host}.${domain}` : domain}{r.store && <span className="ml-1.5 rounded-full bg-[#eef0ff] px-1.5 py-0.5 font-sans text-[10px] text-[#4f46e5]">store</span>}</td>
                        <td className="max-w-[320px] break-all py-2 pr-3 font-mono text-xs">{r.answer}</td>
                        {t.type === "MX" && <td className="py-2 pr-3">{r.priority ?? ""}</td>}
                        <td className="py-2 pr-3 text-xs">{ttlText(r.ttl)}</td>
                        <td className="whitespace-nowrap py-2 text-right">
                          <button type="button" aria-label="Edit" onClick={() => setDraft({ id: r.id, type: r.type, host: r.host || "@", answer: r.answer, ttl: r.ttl, priority: r.priority ?? 10 })} className="rounded-lg p-1.5 hover:bg-[#f4f2fa]"><Pencil className="size-4" /></button>
                          <button type="button" aria-label="Delete" onClick={() => void remove(r)} className="rounded-lg p-1.5 text-red-600 hover:bg-red-50"><Trash2 className="size-4" /></button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
            {draft && draft.type === t.type ? <div className="mt-3">{editor(draft)}</div> : (
              <button type="button" onClick={() => setDraft({ type: t.type, host: "@", answer: "", ttl: 3600, priority: 10 })} className="mt-2 inline-flex items-center gap-1 text-sm font-medium text-[#4f46e5]"><Plus className="size-4" /> Add record</button>
            )}
          </section>
        );
      })}
      <p className="text-xs text-[#6b6280]">Changes go live at the domain&apos;s registrar right away; the rest of the internet sees them within the TTL (up to a few hours).</p>
    </div>
  );
}
