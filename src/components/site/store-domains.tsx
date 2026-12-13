"use client";

// Online store → Domains: open the store on the merchant's own domain.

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
      className="min-h-8 rounded-md border px-2 text-xs"
    >
      {done ? "Copied" : "Copy"}
    </button>
  );
}

export function StoreDomains() {
  const [list, setList] = useState<Domain[] | null>(null);
  const [target, setTarget] = useState("");
  const [missing, setMissing] = useState(false);
  const [input, setInput] = useState("");
  const [busy, setBusy] = useState<string | null>(null);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);

  const load = useCallback(async () => {
    const d = await fetch("/api/site/domains").then((r) => r.json()).catch(() => ({}));
    setMissing(!!d.missing);
    setTarget(d.target ?? "");
    setList(d.domains ?? []);
  }, []);
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- load once
    void load();
  }, [load]);

  async function post(body: Record<string, unknown>, key: string) {
    setBusy(key);
    setMsg(null);
    const r = await fetch("/api/site/domains", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
    const d = await r.json().catch(() => ({}));
    setBusy(null);
    if (!r.ok) setMsg({ ok: false, text: d.error || "Could not save." });
    else if (body.action === "verify") setMsg({ ok: !!d.verified, text: d.verified ? "Connected. Your store opens on this domain." : d.message });
    else if (!body.action) setInput("");
    await load();
  }
  async function remove(d: Domain) {
    if (!confirm(`Remove ${d.domain}? The store stops opening on it.`)) return;
    await fetch(`/api/site/domains?id=${d.id}`, { method: "DELETE" });
    await load();
  }

  if (missing) return <p className="text-sm text-muted-foreground">Custom domains need migration 106. Run it in Supabase, then come back.</p>;
  return (
    <div className="flex w-full max-w-3xl flex-col gap-5">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">Domains</h1>
        <p className="text-sm text-muted-foreground">Open your store on your own address, like shop.yourbrand.com, instead of the Orchidra link.</p>
      </div>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          void post({ domain: input }, "add");
        }}
        className="flex flex-wrap gap-2"
      >
        <label className="sr-only" htmlFor="new-domain">Domain</label>
        <input id="new-domain" value={input} onChange={(e) => setInput(e.target.value)} placeholder="shop.yourbrand.com" autoComplete="off" spellCheck={false} className="min-h-10 flex-1 rounded-lg border bg-background px-3 text-sm" />
        <button type="submit" disabled={!input.trim() || busy === "add"} className="min-h-10 rounded-lg bg-foreground px-4 text-sm font-medium text-background disabled:opacity-50">
          Add domain
        </button>
      </form>
      {msg && <p role="status" className={`rounded-lg p-3 text-sm ${msg.ok ? "bg-emerald-50 text-emerald-900" : "bg-amber-50 text-amber-900"}`}>{msg.text}</p>}
      {list === null ? (
        <p className="text-sm text-muted-foreground">Loading…</p>
      ) : list.length === 0 ? (
        <p className="rounded-xl border border-dashed p-6 text-center text-sm text-muted-foreground">No domains yet.</p>
      ) : (
        <ul className="flex flex-col gap-3">
          {list.map((d) => (
            <li key={d.id} className="flex flex-col gap-3 rounded-xl border p-4">
              <div className="flex flex-wrap items-center gap-2">
                <span className="font-semibold">{d.domain}</span>
                <span className={`rounded-full px-2 py-0.5 text-xs font-medium ${d.verified_at ? "bg-emerald-100 text-emerald-800" : "bg-amber-100 text-amber-800"}`}>{d.verified_at ? "Connected" : "Waiting for DNS"}</span>
                {d.is_primary && <span className="rounded-full bg-muted px-2 py-0.5 text-xs">Main domain</span>}
                <span className="flex-1" />
                {d.verified_at && <a href={`https://${d.domain}`} target="_blank" rel="noopener noreferrer" className="min-h-8 text-sm underline">Open</a>}
                {!d.is_primary && <button type="button" onClick={() => post({ id: d.id, action: "primary" }, d.id)} className="min-h-8 rounded-md px-2 text-sm underline">Make main</button>}
                <button type="button" onClick={() => remove(d)} className="min-h-8 rounded-md px-2 text-sm text-red-700 underline">Remove</button>
              </div>
              {!d.verified_at && (
                <>
                  <p className="text-sm text-muted-foreground">Add these two records where you bought the domain (GoDaddy, Hostinger, Namecheap, Cloudflare…), then press Check.</p>
                  <div className="overflow-x-auto">
                    <table className="w-full min-w-[520px] text-sm">
                      <thead>
                        <tr className="text-left text-xs text-muted-foreground">
                          <th className="p-2" scope="col">Type</th>
                          <th className="p-2" scope="col">Name</th>
                          <th className="p-2" scope="col">Value</th>
                          <th className="p-2" scope="col"><span className="sr-only">Copy</span></th>
                        </tr>
                      </thead>
                      <tbody>
                        <tr className="border-t">
                          <td className="p-2 font-mono">TXT</td>
                          <td className="p-2 font-mono">_orchidra.{d.domain}</td>
                          <td className="p-2 font-mono break-all">{d.verify_token}</td>
                          <td className="p-2"><Copy text={d.verify_token} /></td>
                        </tr>
                        <tr className="border-t">
                          <td className="p-2 font-mono">CNAME</td>
                          <td className="p-2 font-mono">{d.domain}</td>
                          <td className="p-2 font-mono">{target}</td>
                          <td className="p-2"><Copy text={target} /></td>
                        </tr>
                      </tbody>
                    </table>
                  </div>
                  {d.last_error && <p className="text-sm text-amber-800">{d.last_error}</p>}
                  <button type="button" disabled={busy === d.id} onClick={() => post({ id: d.id, action: "verify" }, d.id)} className="min-h-10 self-start rounded-lg border px-4 text-sm font-medium disabled:opacity-50">
                    {busy === d.id ? "Checking…" : "Check"}
                  </button>
                </>
              )}
            </li>
          ))}
        </ul>
      )}
      <p className="text-xs text-muted-foreground">A root domain (yourbrand.com) can&apos;t take a CNAME at most providers: use www.yourbrand.com or shop.yourbrand.com, or an A record to the same address as {target || "the Orchidra app"}.</p>
    </div>
  );
}
