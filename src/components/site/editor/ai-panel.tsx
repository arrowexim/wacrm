"use client";

// Ask AI: describe a change in plain words; the theme changes in the
// preview as one undo step. Nothing is saved until the owner clicks Save.

import { useState } from "react";
import { Loader2, Sparkles, Undo2 } from "lucide-react";
import { cn } from "@/lib/utils";
import type { SiteDoc } from "@/lib/site/doc";
import { TEMPLATE_LABELS, type TemplateId } from "@/lib/site/schema";

interface Turn {
  ask: string;
  summary: string;
  applied: number;
  skipped: number;
  error?: boolean;
}

const IDEAS: Record<string, string[]> = {
  home: [
    "Rewrite the banner for wholesale buyers of raw Indian temple hair",
    "Add an FAQ about shipping, MOQ and payment",
    "Make the whole site feel more luxury: darker colours, serif headings",
    "Add three trust badges below the banner",
  ],
  product: ["Add a short FAQ under the product", "Make the product page cleaner and more spacious"],
  collection: ["Add a banner above the products saying they are factory direct"],
  about: ["Write our About page: a family factory in Chennai exporting since 2011"],
  contact: ["Add our business hours and a WhatsApp button"],
};

export function AiPanel({ doc, template, onApply, onUndo }: { doc: SiteDoc; template: TemplateId; onApply: (doc: SiteDoc, touched: string[]) => void; onUndo: () => void }) {
  const [ask, setAsk] = useState("");
  const [busy, setBusy] = useState(false);
  const [log, setLog] = useState<Turn[]>([]);

  const send = async (text = ask) => {
    const q = text.trim();
    if (!q || busy) return;
    setBusy(true);
    try {
      const res = await fetch("/api/site/ai", { method: "POST", cache: "no-store", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ doc, template, request: q }) });
      const b = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(b?.error ?? `Request failed (${res.status})`);
      if (b.applied > 0) onApply(b.doc as SiteDoc, (b.touched as string[]) ?? []);
      setLog((l) => [...l, { ask: q, summary: b.summary || (b.applied ? "Done." : "Nothing changed."), applied: b.applied ?? 0, skipped: (b.skipped as string[] | undefined)?.length ?? 0 }]);
      setAsk("");
    } catch (e) {
      setLog((l) => [...l, { ask: q, summary: e instanceof Error ? e.message : String(e), applied: 0, skipped: 0, error: true }]);
    } finally {
      setBusy(false);
    }
  };

  const ideas = IDEAS[template] ?? IDEAS.home;
  return (
    <div className="flex min-h-full flex-col gap-3 p-3 text-[13px]">
      <div>
        <h2 className="m-0 flex items-center gap-1.5 text-[15px] font-semibold"><Sparkles className="size-4 text-[#5b3df0]" /> Ask AI</h2>
        <p className="m-0 mt-1 text-[12px] text-[#616161]">Say what to change on <b>{TEMPLATE_LABELS[template].split(" › ").pop()}</b>. You&apos;ll see it in the preview; nothing is saved until you click Save, and Undo takes it back.</p>
      </div>

      {log.length === 0 && (
        <div className="flex flex-col gap-1.5">
          <span className="text-[12px] font-medium text-[#616161]">Try</span>
          {ideas.map((i) => (
            <button key={i} type="button" disabled={busy} onClick={() => void send(i)} className="rounded-lg border border-[#e3e3e3] px-2.5 py-2 text-left text-[12px] hover:bg-[#f6f6f6] disabled:opacity-50">{i}</button>
          ))}
        </div>
      )}

      <ol className="m-0 flex list-none flex-col gap-2 p-0">
        {log.map((t, i) => (
          <li key={i} className="flex flex-col gap-1.5">
            <div className="self-end rounded-xl rounded-br-sm bg-[#ebe7fd] px-2.5 py-1.5 text-[#1a1a1a]">{t.ask}</div>
            <div className={cn("rounded-xl rounded-bl-sm px-2.5 py-1.5", t.error ? "bg-[#fff1f2] text-[#8e0b21]" : "bg-[#f1f1f1]")}>
              {t.summary}
              {t.skipped > 0 && <span className="mt-1 block text-[11px] text-[#616161]">{t.skipped} change{t.skipped === 1 ? "" : "s"} could not be made and were left out.</span>}
              {t.applied > 0 && i === log.length - 1 && (
                <button type="button" onClick={() => { onUndo(); setLog((l) => l.map((x, j) => (j === i ? { ...x, applied: 0, summary: x.summary + " (undone)" } : x))); }} className="mt-1 flex items-center gap-1 text-[12px] font-medium text-[#5b3df0]"><Undo2 className="size-3.5" /> Undo this</button>
              )}
            </div>
          </li>
        ))}
        {busy && <li className="flex items-center gap-2 text-[12px] text-[#616161]"><Loader2 className="size-4 animate-spin" /> Working on it…</li>}
      </ol>

      <form className="sticky bottom-0 mt-auto flex flex-col gap-2 bg-white pt-1" onSubmit={(e) => { e.preventDefault(); void send(); }}>
        <label className="sr-only" htmlFor="ai-ask">What should change?</label>
        <textarea
          id="ai-ask"
          rows={3}
          maxLength={600}
          value={ask}
          onChange={(e) => setAsk(e.target.value)}
          onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); void send(); } }}
          placeholder="e.g. Change the banner to a Diwali sale with a red colour scheme"
          className="w-full resize-none rounded-lg border border-[#d4d4d4] px-2.5 py-2 text-[13px] outline-none focus:border-[#5b3df0]"
        />
        <button type="submit" disabled={!ask.trim() || busy} className="flex min-h-9 items-center justify-center gap-1.5 rounded-lg bg-[#5b3df0] px-4 text-[13px] font-semibold text-white disabled:opacity-50">
          {busy ? <Loader2 className="size-4 animate-spin" /> : <Sparkles className="size-4" />} Make the change
        </button>
        <p className="m-0 text-[11px] text-[#8a8a8a]">Uses your AI key from Settings → AI. AI can&apos;t add photos; it will tell you where one is needed.</p>
      </form>
    </div>
  );
}
