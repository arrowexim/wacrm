"use client";

// Shown instead of the store when it has a password and the visitor
// hasn't entered it yet.

import { useState, type FormEvent } from "react";

export function PasswordPage({ token, title, message }: { token: string; title: string; message: string }) {
  const [pw, setPw] = useState("");
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);
  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setErr("");
    try {
      const res = await fetch(`/api/public/store/${token}/unlock`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ password: pw }) });
      const b = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(b?.error ?? "That password is not right.");
      window.location.reload();
    } catch (x) {
      setErr(x instanceof Error ? x.message : String(x));
      setBusy(false);
    }
  };
  return (
    <main className="flex min-h-dvh items-center justify-center bg-[#faf8f4] p-6 text-[#1b1722]">
      <div className="flex w-full max-w-sm flex-col gap-5 text-center">
        <h1 className="m-0 text-3xl" style={{ fontFamily: "var(--font-site-serif), Georgia, serif" }}>{title}</h1>
        <p className="m-0 text-sm text-[#4a4452]">{message}</p>
        <form onSubmit={submit} className="flex flex-col gap-3 text-left">
          <label className="flex flex-col gap-1.5 text-sm">
            Store password
            <input type="password" required value={pw} onChange={(e) => setPw(e.target.value)} autoComplete="current-password" className="min-h-12 rounded-xl border border-[#d9d2c6] bg-white px-3 text-base" />
          </label>
          <button type="submit" disabled={busy} className="min-h-12 rounded-xl bg-[#1b1722] text-sm font-semibold text-white disabled:opacity-60">{busy ? "Checking…" : "Enter"}</button>
          {err && <p role="alert" className="m-0 text-sm text-[#b42318]">{err}</p>}
        </form>
      </div>
    </main>
  );
}
