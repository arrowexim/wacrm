"use client";

import { isRootDomain } from "@/lib/store/domains";

// Online store → Domains: open the store on the merchant's own domain.

import Link from "next/link";
import { DomainShop } from "./domain-shop";
import { useCallback, useEffect, useState } from "react";

interface Domain {
  id: string;
  domain: string;
  verify_token: string;
  verified_at: string | null;
  is_primary: boolean;
  last_check_at: string | null;
  last_error: string | null;
}

function Copy({ text }: { text: string }) {
  const [done, setDone] = useState(false);
  return (
    <button
      type="button"
      onClick={() => {
        void navigator.clipboard?.writeText(text).then(() => {
          setDone(true);
          setTimeout(() => setDone(false), 1500);
        });
      }}
      className="min-h-8 rounded-lg border bg-white px-2.5 text-xs font-medium"
    >
      {done ? "Copied" : "Copy"}
    </button>
  );
}

export function StoreDomains() {
  const [list, setList] = useState<Domain[] | null>(null);
  const [target, setTarget] = useState("");
  const [targetIp, setTargetIp] = useState<string | null>(null);
  const [missing, setMissing] = useState(false);
  const [input, setInput] = useState("");
  const [busy, setBusy] = useState<string | null>(null);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [addError, setAddError] = useState<string | null>(null);
  /** A name typed without its ending (thehumanhairstore), so the .com can be offered. */
  const bare = input.trim().replace(/^https?:\/\//i, "").replace(/\/.*$/, "");
  const noEnding = !!bare && !bare.includes(".") && /^[a-z0-9-]+$/i.test(bare);

  const load = useCallback(async () => {
    const d = await fetch("/api/site/domains").then((r) => r.json()).catch(() => ({}));
    setMissing(!!d.missing);
    setTarget(d.target ?? "");
    setTargetIp(d.targetIp ?? null);
    setList(d.domains ?? []);
  }, []);
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- load once
    void load();
  }, [load]);

  async function post(body: Record<string, unknown>, key: string) {
    setBusy(key);
    setMsg(null);
    setAddError(null);
    const r = await fetch("/api/site/domains", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
    const d = await r.json().catch(() => ({}));
    setBusy(null);
    if (!r.ok && !body.action) setAddError(d.error || "Could not add this domain.");
    else if (!r.ok) setMsg({ ok: false, text: d.error || "Could not save." });
    else if (body.action === "verify") setMsg({ ok: !!d.verified, text: d.verified ? "Connected. Your store opens on this domain." : d.message });
    else if (!body.action) setInput("");
    await load();
  }
  async function remove(d: Domain) {
    if (!confirm(`Remove ${d.domain}? The store stops opening on it.`)) return;
    await fetch(`/api/site/domains?id=${d.id}`, { method: "DELETE" });
    await load();
  }

  if (missing) return <p className="text-sm text-[#6b6280]">Custom domains need migration 106. Run it in Supabase, then come back.</p>;
  const live = (list ?? []).filter((d) => d.verified_at);
  const main = live.find((d) => d.is_primary) ?? live[0];
  const card = "rounded-3xl border bg-white p-5 shadow-[0_1px_2px_rgba(20,15,34,.04),0_12px_32px_-16px_rgba(20,15,34,.12)]";
  return (
    <div className="flex w-full flex-col gap-5">
      <div className="relative overflow-hidden rounded-3xl bg-[#140f22] p-6 text-white shadow-[0_30px_80px_-30px_rgba(109,76,255,.55)]">
        <div className="pointer-events-none absolute -right-20 -top-24 size-72 rounded-full bg-[#4f46e5]/40 blur-3xl" />
        <div className="pointer-events-none absolute -bottom-28 left-1/3 size-64 rounded-full bg-[#7c3aed]/20 blur-3xl" />
        <div className="relative flex flex-wrap items-end gap-5">
          <div className="min-w-0 flex-1">
            <p className="text-xs uppercase tracking-[0.2em] text-white/60">Domains</p>
            <h1 className="mt-1 font-display text-4xl leading-tight">Your store, on your own address</h1>
            <p className="mt-1 text-sm text-white/70">Connect a domain you own, like shop.yourbrand.com. HTTPS is set up for you once it points here.</p>
          </div>
          <div className="rounded-2xl border border-white/15 bg-white/[0.06] px-4 py-3">
            <p className="text-[10px] uppercase tracking-wider text-white/60">Main domain</p>
            <p className="mt-0.5 font-medium">{main ? main.domain : "Not connected yet"}</p>
          </div>
        </div>
        <form
          onSubmit={(e) => {
            e.preventDefault();
            if (noEnding) {
              setAddError(`Add the ending, like ${bare.toLowerCase()}.com`);
              return;
            }
            void post({ domain: input }, "add");
          }}
          className="relative mt-5 flex flex-wrap gap-2 rounded-2xl bg-white p-1.5"
        >
          <label className="sr-only" htmlFor="new-domain">Domain</label>
          <span className="hidden items-center pl-3 text-sm text-[#6b6280] sm:flex">https://</span>
          <input id="new-domain" value={input} onChange={(e) => { setInput(e.target.value); setAddError(null); }} placeholder="shop.yourbrand.com" autoComplete="off" spellCheck={false} className="min-h-11 min-w-0 flex-1 bg-transparent px-2 text-sm text-[#140f22] outline-none" />
          <button type="submit" disabled={!input.trim() || busy === "add"} className="min-h-11 rounded-xl bg-[#4f46e5] px-5 text-sm font-semibold text-white disabled:opacity-50">
            {busy === "add" ? "Adding…" : "Connect domain"}
          </button>
        </form>
        {addError && (
          <div role="alert" className="relative mt-2 flex flex-wrap items-center gap-2 rounded-xl bg-amber-50 px-3 py-2 text-sm text-amber-900">
            <span>{addError}</span>
            {noEnding && (
              <button type="button" onClick={() => { setInput(`${bare.toLowerCase()}.com`); setAddError(null); }} className="rounded-lg bg-amber-900 px-2.5 py-1 text-xs font-semibold text-white">
                Use {bare.toLowerCase()}.com
              </button>
            )}
          </div>
        )}
      </div>

      <DomainShop onBought={() => void load()} />

      {msg && <p role="status" className={`rounded-2xl p-3 text-sm ${msg.ok ? "bg-emerald-50 text-emerald-900" : "bg-amber-50 text-amber-900"}`}>{msg.text}</p>}

      <div className="grid gap-4 lg:grid-cols-[1fr_320px]">
        <div className="flex flex-col gap-3">
          {list === null ? (
            <p className="text-sm text-[#6b6280]">Loading…</p>
          ) : list.length === 0 ? (
            <div className={`${card} text-center`}>
              <p className="font-display text-2xl">No domains yet</p>
              <p className="mt-1 text-sm text-[#6b6280]">Add one above. You&apos;ll get two DNS records to paste where you bought it.</p>
            </div>
          ) : (
            list.map((d) => {
              const steps = [
                { label: "Added", done: true },
                { label: "DNS records", done: !!d.verified_at || !!d.last_check_at },
                { label: "Verified", done: !!d.verified_at },
                { label: "Live with HTTPS", done: !!d.verified_at && !d.last_error },
              ];
              return (
                <div key={d.id} className={`${card} flex flex-col gap-4`}>
                  <div className="flex flex-wrap items-center gap-2">
                    <span className={`grid size-10 place-items-center rounded-xl ${d.verified_at ? "bg-emerald-50 text-emerald-700" : "bg-amber-50 text-amber-700"}`}>
                      <svg aria-hidden="true" viewBox="0 0 24 24" className="size-5" fill="none" stroke="currentColor" strokeWidth="2"><circle cx="12" cy="12" r="9" /><path d="M3 12h18M12 3a14 14 0 0 1 0 18M12 3a14 14 0 0 0 0 18" /></svg>
                    </span>
                    <div className="min-w-0">
                      <p className="truncate font-semibold">{d.domain}</p>
                      <p className="text-xs text-[#6b6280]">{d.verified_at ? `Connected ${new Date(d.verified_at).toLocaleDateString()}` : d.last_check_at ? `Last checked ${new Date(d.last_check_at).toLocaleString()}` : "Waiting for DNS records"}</p>
                    </div>
                    {d.is_primary && <span className="rounded-full bg-[#f1edff] px-2.5 py-0.5 text-xs font-medium text-[#4b32c8]">Main domain</span>}
                    <span className="flex-1" />
                    {d.verified_at && <a href={`https://${d.domain}`} target="_blank" rel="noopener noreferrer" className="min-h-9 rounded-xl border px-3 py-2 text-sm">Open</a>}
                    {!d.is_primary && d.verified_at && <button type="button" onClick={() => post({ id: d.id, action: "primary" }, d.id)} className="min-h-9 rounded-xl border px-3 text-sm">Make main</button>}
                    <button type="button" onClick={() => remove(d)} className="min-h-9 rounded-xl px-3 text-sm text-red-700 hover:bg-red-50">Remove</button>
                  </div>
                  <ol className="grid grid-cols-4 gap-2">
                    {steps.map((st, i) => (
                      <li key={st.label} className="flex flex-col gap-1.5">
                        <span className={`h-1.5 rounded-full ${st.done ? "bg-[#4f46e5]" : "bg-[#ece9f5]"}`} />
                        <span className={`text-[11px] ${st.done ? "font-medium text-[#140f22]" : "text-[#6b6280]"}`}>{i + 1}. {st.label}</span>
                      </li>
                    ))}
                  </ol>
                  {!d.verified_at && (
                    <>
                      <p className="text-sm text-[#6b6280]">Add these two records where you bought the domain (GoDaddy, Hostinger, Namecheap, Cloudflare…), then press Check. DNS can take up to an hour.</p>
                      <div className="overflow-x-auto rounded-2xl border">
                        <table className="w-full min-w-[520px] text-sm">
                          <thead className="bg-[#faf9fd]">
                            <tr className="text-left text-xs text-[#6b6280]">
                              <th className="p-3" scope="col">Type</th>
                              <th className="p-3" scope="col">Name / host</th>
                              <th className="p-3" scope="col">Value</th>
                              <th className="p-3" scope="col"><span className="sr-only">Copy</span></th>
                            </tr>
                          </thead>
                          <tbody>
                            <tr className="border-t">
                              <td className="p-3 font-mono">TXT</td>
                              <td className="p-3 font-mono">_orchidra.{d.domain}</td>
                              <td className="break-all p-3 font-mono">{d.verify_token}</td>
                              <td className="p-3"><Copy text={d.verify_token} /></td>
                            </tr>
                            <tr className="border-t">
                              {isRootDomain(d.domain) && targetIp ? (
                                <>
                                  <td className="p-3 font-mono">A</td>
                                  <td className="p-3 font-mono">{d.domain} <span className="font-sans text-xs text-[#6b6280]">(often @; remove its other A records)</span></td>
                                  <td className="p-3 font-mono">{targetIp}</td>
                                  <td className="p-3"><Copy text={targetIp} /></td>
                                </>
                              ) : (
                                <>
                                  <td className="p-3 font-mono">CNAME</td>
                                  <td className="p-3 font-mono">{d.domain}</td>
                                  <td className="p-3 font-mono">{target}</td>
                                  <td className="p-3"><Copy text={target} /></td>
                                </>
                              )}
                            </tr>
                          </tbody>
                        </table>
                      </div>
                      {d.last_error && <p className="rounded-xl bg-amber-50 p-3 text-sm text-amber-900">{d.last_error}</p>}
                      <button type="button" disabled={busy === d.id} onClick={() => post({ id: d.id, action: "verify" }, d.id)} className="min-h-10 self-start rounded-xl bg-[#140f22] px-5 text-sm font-semibold text-white disabled:opacity-50">
                        {busy === d.id ? "Checking…" : "Check connection"}
                      </button>
                    </>
                  )}
                </div>
              );
            })
          )}
        </div>
        <div className="flex flex-col gap-4">
          <div className={card}>
            <h2 className="font-semibold">Good to know</h2>
            <ul className="mt-2 flex flex-col gap-2 text-sm text-[#6b6280]">
              <li>Use a subdomain like <b className="text-[#140f22]">shop.</b> or <b className="text-[#140f22]">www.</b>. A root domain (yourbrand.com) can&apos;t take a CNAME at most providers; use an A record to the same address as {target || "the OrchidBird app"} instead.</li>
              <li>Search engines and AI assistants only index your store on its own domain.</li>
              <li>The main domain is the one used in links, the sitemap and structured data.</li>
            </ul>
          </div>
          <Link href="/store/seo" className={`${card} block hover:-translate-y-0.5 transition`}>
            <p className="font-semibold">Next: SEO &amp; GEO</p>
            <p className="mt-1 text-sm text-[#6b6280]">Set your Google listing, sitemap, AI summary and business location.</p>
          </Link>
        </div>
      </div>
    </div>
  );
}
