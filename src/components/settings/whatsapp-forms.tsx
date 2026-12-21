"use client";

// Settings → WhatsApp → Forms: forms buyers fill in inside WhatsApp
// (quotes, bookings, feedback, delivery details). Build one, publish it to
// WhatsApp, send it from any chat, and see the answers here.

import { useCallback, useEffect, useState } from "react";
import { ArrowDown, ArrowUp, ClipboardList, Download, Loader2, Pencil, Plus, Trash2, X } from "lucide-react";
import { toast } from "sonner";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { FIELD_TYPES, FORM_LIMITS, FORM_PRESETS, type FieldType, type FormField, type FormKind } from "@/lib/whatsapp/forms";

interface Form { id: string; name: string; kind: FormKind; title: string; intro: string | null; cta: string; fields: FormField[]; status: string; status_note: string | null; responses: number }
type Draft = { id?: string; name: string; kind: FormKind; title: string; intro: string; cta: string; fields: { label: string; type: FieldType; required: boolean; options: string }[] };

const field = "h-10 w-full rounded-xl border bg-background px-3 text-sm";
const KIND_LABEL: Record<FormKind, string> = { lead: "Get a quote", booking: "Booking", feedback: "Feedback", order: "Delivery details", custom: "Blank form" };

function fromPreset(kind: FormKind): Draft {
  if (kind === "custom") return { name: "", kind, title: "", intro: "", cta: "Fill in", fields: [{ label: "Your name", type: "text", required: true, options: "" }] };
  const p = FORM_PRESETS[kind];
  return { name: p.name, kind, title: p.title, intro: p.intro, cta: p.cta, fields: p.fields.map((x) => ({ label: x.label, type: x.type, required: x.required, options: (x.options ?? []).join("\n") })) };
}

export function WhatsAppFormsCard() {
  const [forms, setForms] = useState<Form[] | null>(null);
  const [needs, setNeeds] = useState(false);
  const [draft, setDraft] = useState<Draft | null>(null);
  const [busy, setBusy] = useState(false);
  const [view, setView] = useState<Form | null>(null);

  const load = useCallback(async () => {
    const r = await fetch("/api/whatsapp/forms");
    const d = await r.json().catch(() => ({}));
    setNeeds(!!d.needs123);
    setForms(d.forms ?? []);
  }, []);
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- load once
    void load();
  }, [load]);

  async function save() {
    if (!draft) return;
    setBusy(true);
    const body = { ...draft, fields: draft.fields.map((x) => ({ label: x.label, type: x.type, required: x.required, options: x.options.split("\n").map((o) => o.trim()).filter(Boolean) })) };
    const r = await fetch("/api/whatsapp/forms", { method: draft.id ? "PUT" : "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
    const d = await r.json().catch(() => ({}));
    setBusy(false);
    await load();
    if (!r.ok) return toast.error(d.error || "Could not publish.");
    toast.success(d.published ? "Published. Send it from any chat: + → Send a form." : d.note || "Saved.");
    setDraft(null);
  }
  async function remove(f: Form) {
    if (!confirm(`Delete "${f.name}" and its ${f.responses} response${f.responses === 1 ? "" : "s"}? Buyers can no longer open it.`)) return;
    const r = await fetch(`/api/whatsapp/forms/${f.id}`, { method: "DELETE" });
    if (!r.ok) return toast.error("Could not delete.");
    toast.success("Form deleted.");
    await load();
  }

  const upd = (i: number, patch: Partial<Draft["fields"][number]>) => setDraft((d) => (d ? { ...d, fields: d.fields.map((x, j) => (j === i ? { ...x, ...patch } : x)) } : d));
  const move = (i: number, by: number) => setDraft((d) => {
    if (!d) return d;
    const f = [...d.fields];
    const j = i + by;
    if (j < 0 || j >= f.length) return d;
    [f[i], f[j]] = [f[j], f[i]];
    return { ...d, fields: f };
  });

  return (
    <Card id="forms" className="scroll-mt-24">
      <CardHeader>
        <CardTitle className="flex items-center gap-2 text-foreground"><ClipboardList className="size-5 text-primary" />WhatsApp forms</CardTitle>
        <CardDescription>Forms buyers fill in without leaving WhatsApp: quote requests, bookings, feedback, delivery details. Answers land in the chat and here.</CardDescription>
      </CardHeader>
      <CardContent className="flex flex-col gap-4 text-sm">
        {needs ? (
          <p className="m-0 rounded-xl border border-amber-300 bg-amber-50 p-3 text-amber-900">Run migration 123 in Supabase to turn on WhatsApp forms.</p>
        ) : !forms ? (
          <Loader2 className="size-5 animate-spin" />
        ) : (
          <>
            {forms.length > 0 && (
              <ul className="m-0 flex list-none flex-col gap-2 p-0">
                {forms.map((f) => (
                  <li key={f.id} className="flex flex-wrap items-center gap-3 rounded-xl border p-3">
                    <ClipboardList className="size-5 text-muted-foreground" />
                    <div className="min-w-0 flex-1">
                      <div className="font-semibold">{f.name} <span className={`ml-1 rounded-full px-2 py-0.5 text-[11px] font-semibold ${f.status === "published" ? "bg-emerald-100 text-emerald-800" : f.status === "failed" ? "bg-red-100 text-red-800" : "bg-zinc-100 text-zinc-700"}`}>{f.status === "published" ? "Live" : f.status === "failed" ? "Not published" : "Draft"}</span></div>
                      <div className="text-xs text-muted-foreground">{f.fields.length} question{f.fields.length === 1 ? "" : "s"} · {f.responses} response{f.responses === 1 ? "" : "s"}</div>
                      {f.status_note && <div className="text-xs text-red-700">{f.status_note}</div>}
                    </div>
                    <button type="button" onClick={() => setView(f)} className="h-9 rounded-xl border px-3 text-xs font-medium hover:bg-muted">Responses</button>
                    <button type="button" aria-label={`Edit ${f.name}`} onClick={() => setDraft({ id: f.id, name: f.name, kind: f.kind, title: f.title, intro: f.intro ?? "", cta: f.cta, fields: f.fields.map((x) => ({ label: x.label, type: x.type, required: x.required, options: (x.options ?? []).join("\n") })) })} className="grid size-9 place-items-center rounded-xl border hover:bg-muted"><Pencil className="size-4" /></button>
                    <button type="button" aria-label={`Delete ${f.name}`} onClick={() => void remove(f)} className="grid size-9 place-items-center rounded-xl border text-red-700 hover:bg-red-50"><Trash2 className="size-4" /></button>
                  </li>
                ))}
              </ul>
            )}
            <div>
              <div className="mb-2 text-xs font-medium text-muted-foreground">{forms.length ? "New form" : "Start from a ready-made form"}</div>
              <div className="grid gap-2 sm:grid-cols-3">
                {(["lead", "booking", "feedback", "order", "custom"] as FormKind[]).map((k) => (
                  <button key={k} type="button" onClick={() => setDraft(fromPreset(k))} className="flex items-center gap-2 rounded-xl border p-3 text-left hover:border-primary/40 hover:bg-primary/5">
                    <Plus className="size-4 text-primary" /><span className="font-medium">{KIND_LABEL[k]}</span>
                  </button>
                ))}
              </div>
            </div>
          </>
        )}
      </CardContent>

      <Dialog open={!!draft} onOpenChange={(v) => !v && setDraft(null)}>
        <DialogContent className="max-h-[92vh] max-w-2xl overflow-y-auto">
          <DialogHeader>
            <DialogTitle>{draft?.id ? "Edit form" : "New form"}</DialogTitle>
            <DialogDescription>Saving publishes it to WhatsApp. Questions can be up to {FORM_LIMITS.label} characters (WhatsApp&apos;s limit).</DialogDescription>
          </DialogHeader>
          {draft && (
            <div className="flex flex-col gap-3 text-sm">
              <div className="grid gap-3 sm:grid-cols-2">
                <label className="flex flex-col gap-1 text-xs font-medium">Name (only you see it)<input value={draft.name} onChange={(e) => setDraft({ ...draft, name: e.target.value })} maxLength={100} className={field} /></label>
                <label className="flex flex-col gap-1 text-xs font-medium">Button text in the chat<input value={draft.cta} onChange={(e) => setDraft({ ...draft, cta: e.target.value })} maxLength={FORM_LIMITS.cta} className={field} /></label>
              </div>
              <label className="flex flex-col gap-1 text-xs font-medium">Title at the top of the form<input value={draft.title} onChange={(e) => setDraft({ ...draft, title: e.target.value })} maxLength={FORM_LIMITS.title} className={field} /></label>
              <label className="flex flex-col gap-1 text-xs font-medium">Intro (optional)<input value={draft.intro} onChange={(e) => setDraft({ ...draft, intro: e.target.value })} maxLength={FORM_LIMITS.intro} className={field} /></label>
              <div className="text-xs font-medium">Questions</div>
              <ol className="m-0 flex list-none flex-col gap-2 p-0">
                {draft.fields.map((x, i) => (
                  <li key={i} className="flex flex-col gap-2 rounded-xl border p-3">
                    <div className="flex flex-wrap items-center gap-2">
                      <input value={x.label} onChange={(e) => upd(i, { label: e.target.value })} maxLength={FORM_LIMITS.label} placeholder="Question" aria-label={`Question ${i + 1}`} className={`${field} min-w-0 flex-1`} />
                      <select value={x.type} onChange={(e) => upd(i, { type: e.target.value as FieldType })} aria-label={`Answer type for question ${i + 1}`} className={`${field} w-36`}>{FIELD_TYPES.map(([t, l]) => <option key={t} value={t}>{l}</option>)}</select>
                      <label className="flex items-center gap-1 text-xs"><input type="checkbox" checked={x.required} onChange={(e) => upd(i, { required: e.target.checked })} />Required</label>
                      <button type="button" aria-label="Move up" onClick={() => move(i, -1)} className="grid size-8 place-items-center rounded-lg border"><ArrowUp className="size-3.5" /></button>
                      <button type="button" aria-label="Move down" onClick={() => move(i, 1)} className="grid size-8 place-items-center rounded-lg border"><ArrowDown className="size-3.5" /></button>
                      <button type="button" aria-label="Remove question" onClick={() => setDraft({ ...draft, fields: draft.fields.filter((_, j) => j !== i) })} className="grid size-8 place-items-center rounded-lg border text-red-700"><X className="size-3.5" /></button>
                    </div>
                    {x.type === "choice" && <textarea value={x.options} onChange={(e) => upd(i, { options: e.target.value })} rows={3} placeholder={"One choice per line\nMorning\nAfternoon"} className="rounded-xl border bg-background p-2 text-sm" />}
                  </li>
                ))}
              </ol>
              {draft.fields.length < FORM_LIMITS.fields && (
                <button type="button" onClick={() => setDraft({ ...draft, fields: [...draft.fields, { label: "", type: "text", required: false, options: "" }] })} className="inline-flex h-9 w-fit items-center gap-1 rounded-xl border px-3 text-xs font-medium hover:bg-muted"><Plus className="size-3.5" />Add question</button>
              )}
              <div className="flex justify-end gap-2 border-t pt-3">
                <button type="button" onClick={() => setDraft(null)} className="h-10 rounded-xl border px-4">Cancel</button>
                <button type="button" disabled={busy} onClick={() => void save()} className="h-10 rounded-xl bg-gradient-to-r from-indigo-600 to-violet-600 px-4 font-semibold text-white disabled:opacity-50">{busy ? "Publishing to WhatsApp…" : "Save and publish"}</button>
              </div>
            </div>
          )}
        </DialogContent>
      </Dialog>

      <Responses form={view} onClose={() => setView(null)} />
    </Card>
  );
}

function Responses({ form, onClose }: { form: Form | null; onClose: () => void }) {
  const [rows, setRows] = useState<{ id: string; answers: Record<string, string>; created_at: string; contacts: { name: string | null; phone: string | null } | null }[] | null>(null);
  useEffect(() => {
    if (!form) return;
    // eslint-disable-next-line react-hooks/set-state-in-effect -- load for the opened form
    setRows(null);
    fetch(`/api/whatsapp/forms/${form.id}`).then((r) => r.json()).then((d) => setRows(d.responses ?? [])).catch(() => setRows([]));
  }, [form]);
  return (
    <Dialog open={!!form} onOpenChange={(v) => !v && onClose()}>
      <DialogContent className="max-h-[90vh] max-w-3xl overflow-y-auto">
        <DialogHeader>
          <DialogTitle>{form?.name}: responses</DialogTitle>
          <DialogDescription>Newest first. Download them for a spreadsheet.</DialogDescription>
        </DialogHeader>
        {form && <a href={`/api/whatsapp/forms/${form.id}?csv=1`} className="inline-flex h-9 w-fit items-center gap-2 rounded-xl border px-3 text-xs font-medium hover:bg-muted"><Download className="size-3.5" />Download CSV</a>}
        {!rows ? <Loader2 className="size-5 animate-spin" /> : rows.length === 0 ? <p className="text-sm text-muted-foreground">No responses yet. Send the form from a chat: + → Send a form.</p> : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[560px] text-sm">
              <thead><tr className="border-b text-left text-xs text-muted-foreground"><th className="py-2">When</th><th className="py-2">Buyer</th>{form?.fields.map((f) => <th key={f.key} className="py-2">{f.label}</th>)}</tr></thead>
              <tbody>
                {rows.map((r) => (
                  <tr key={r.id} className="border-b align-top last:border-0">
                    <td className="py-2 pr-3 text-xs text-muted-foreground">{new Date(r.created_at).toLocaleString()}</td>
                    <td className="py-2 pr-3">{r.contacts?.name ?? r.contacts?.phone ?? "—"}</td>
                    {form?.fields.map((f) => <td key={f.key} className="py-2 pr-3">{r.answers?.[f.key] ?? "—"}</td>)}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}
