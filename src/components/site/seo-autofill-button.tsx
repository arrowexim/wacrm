"use client";

// "Fill with AI": asks OrchidBird's AI to draft the SEO & GEO fields from the
// store's own facts, then fills only what is still empty. Nothing is saved
// until the owner presses Save, so every word can be checked first.

import { useState } from "react";
import { Loader2, Sparkles } from "lucide-react";
import { toast } from "sonner";
import type { StoreContent } from "@/lib/site/content";

interface Fill {
  draft: { title: string; description: string; keywords: string[]; ai_summary: string; faqs: { q: string; a: string }[]; founded: string; price_range: string; areas: string[] };
  business: { legal_name: string; phone: string; email: string; street: string; city: string; region: string; postcode: string; country: string; hours: string };
  share_image: string;
}

/** Fills the empty fields of the store content from an AI draft; returns the new content and how many fields it filled. */
export function applyFill(c: StoreContent, f: Fill): { content: StoreContent; filled: number } {
  let n = 0;
  const pick = <T,>(cur: T, next: T, empty: (v: T) => boolean): T => {
    if (empty(cur) && !empty(next)) {
      n++;
      return next;
    }
    return cur;
  };
  const blank = (v: string) => !v || !v.trim();
  const none = (v: unknown[]) => !v.length;
  const prefs = {
    ...c.prefs,
    title: pick(c.prefs.title, f.draft.title, blank),
    description: pick(c.prefs.description, f.draft.description, blank),
    share_image: pick(c.prefs.share_image, f.share_image, blank),
  };
  const b = c.seo.business;
  const business = { ...b };
  for (const k of ["legal_name", "phone", "email", "street", "city", "region", "postcode", "country", "hours"] as const) business[k] = pick(b[k], f.business[k], blank);
  business.founded = pick(b.founded, f.draft.founded, blank);
  business.price_range = pick(b.price_range, f.draft.price_range, blank);
  const goodFaqs = c.seo.faqs.filter((x) => x.q.trim() && x.a.trim());
  const faqs = goodFaqs.length >= 3 ? c.seo.faqs : [...goodFaqs, ...f.draft.faqs.filter((x) => !goodFaqs.some((g) => g.q.toLowerCase() === x.q.toLowerCase()))].slice(0, 15);
  if (faqs !== c.seo.faqs) n++;
  const seo = {
    ...c.seo,
    keywords: pick(c.seo.keywords, f.draft.keywords, none),
    ai_summary: pick(c.seo.ai_summary, f.draft.ai_summary, blank),
    areas: pick(c.seo.areas, f.draft.areas, none),
    faqs,
    business,
  };
  return { content: { ...c, prefs, seo }, filled: n };
}

export function SeoAutofillButton({ content, onFill, dark = false }: { content: StoreContent | null; onFill: (c: StoreContent) => void; dark?: boolean }) {
  const [busy, setBusy] = useState(false);
  async function run() {
    if (!content) return;
    setBusy(true);
    const r = await fetch("/api/site/seo/autofill", { method: "POST" });
    const d = await r.json().catch(() => ({}));
    setBusy(false);
    if (!r.ok) {
      toast.error(d.error || "The AI could not fill this in.");
      return;
    }
    const { content: next, filled } = applyFill(content, d as Fill);
    onFill(next);
    toast.success(filled ? `Filled ${filled} field${filled === 1 ? "" : "s"} from your store's own facts. Check them, then press Save.` : "Everything already has a value. Clear a field to let AI write it.");
  }
  return (
    <button
      type="button"
      onClick={() => void run()}
      disabled={busy || !content}
      title="Drafts the empty fields from your products, pages, shipping, payments and business details. Nothing is saved until you press Save."
      className={`inline-flex min-h-10 items-center gap-2 rounded-2xl px-4 text-sm font-semibold disabled:opacity-60 ${dark ? "bg-white text-[#140f22]" : "bg-gradient-to-r from-indigo-600 to-violet-600 text-white"}`}
    >
      {busy ? <Loader2 className="size-4 animate-spin" /> : <Sparkles className="size-4" />}
      {busy ? "Writing from your store…" : "Fill everything with AI"}
    </button>
  );
}
