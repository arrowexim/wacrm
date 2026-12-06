"use client";

// One invoice, laid out to print or save as PDF (the browser's Print →
// Save as PDF). The buttons hide when printing.

import { useCallback, useEffect, useState } from "react";
import { Loader2, Printer } from "lucide-react";
import { toast } from "sonner";
import { amountInWords, type InvoiceLine, type SellerDetails } from "@/lib/invoices";

interface Invoice {
  id: string;
  kind: "proforma" | "commercial";
  number: string;
  status: "issued" | "paid" | "void";
  issued_on: string;
  due_on: string | null;
  currency: string;
  buyer_name: string | null;
  buyer_company: string | null;
  buyer_address: string | null;
  buyer_country: string | null;
  buyer_phone: string | null;
  buyer_email: string | null;
  lines: InvoiceLine[];
  subtotal: number;
  discount: number;
  shipping: number;
  fee: number;
  tax: number;
  total: number;
  notes: string | null;
  terms: string | null;
  seller: SellerDetails;
}

const money = (n: number) => Number(n).toLocaleString("en", { minimumFractionDigits: 2, maximumFractionDigits: 2 });

export function InvoiceView({ id }: { id: string }) {
  const [inv, setInv] = useState<Invoice | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const load = useCallback(async () => {
    const res = await fetch(`/api/invoices/${id}`);
    const body = await res.json().catch(() => ({}));
    if (!res.ok) setError(body?.error ?? "Could not load the invoice.");
    else setInv(body.invoice);
  }, [id]);
  useEffect(() => {
    void load();
  }, [load]);

  const setStatus = async (status: Invoice["status"]) => {
    setBusy(true);
    try {
      const res = await fetch(`/api/invoices/${id}`, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ status }) });
      const body = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(body?.error ?? "Could not update.");
      await load();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  };

  if (error) return <p className="p-4 text-sm text-destructive">{error}</p>;
  if (!inv) return <Loader2 className="mx-auto mt-8 size-5 animate-spin text-muted-foreground" />;
  const s = inv.seller ?? ({} as SellerDetails);
  const title = inv.kind === "proforma" ? "PROFORMA INVOICE" : "COMMERCIAL INVOICE";
  const hasHs = inv.lines.some((l) => l.hs_code);
  const extras: [string, number, boolean?][] = [
    ["Discount", inv.discount, true],
    ["Shipping", inv.shipping],
    ["Payment fee", inv.fee],
    ["Tax", inv.tax],
  ];

  return (
    <div className="mx-auto max-w-3xl p-4 md:p-6">
      <div className="mb-3 flex flex-wrap gap-2 print:hidden">
        <button onClick={() => window.print()} className="flex h-10 items-center gap-1.5 rounded-xl bg-primary px-3.5 text-sm font-semibold text-primary-foreground">
          <Printer className="size-4" aria-hidden="true" /> Print or save PDF
        </button>
        {inv.kind === "commercial" && inv.status === "issued" && (
          <button disabled={busy} onClick={() => setStatus("paid")} className="h-10 rounded-xl border px-3 text-sm font-semibold">
            Mark paid
          </button>
        )}
        {inv.status === "paid" && (
          <button disabled={busy} onClick={() => setStatus("issued")} className="h-10 rounded-xl border px-3 text-sm font-semibold">
            Mark unpaid
          </button>
        )}
        {inv.status !== "void" ? (
          <button disabled={busy} onClick={() => setStatus("void")} className="h-10 rounded-xl border px-3 text-sm font-semibold text-destructive">
            Void
          </button>
        ) : (
          <button disabled={busy} onClick={() => setStatus("issued")} className="h-10 rounded-xl border px-3 text-sm font-semibold">
            Restore
          </button>
        )}
      </div>

      <article className="rounded-2xl border bg-white p-6 text-[13px] leading-snug text-black print:rounded-none print:border-0 print:p-0">
        {inv.status === "void" && <p className="mb-2 text-center text-lg font-bold text-red-600">VOID</p>}
        <header className="flex flex-wrap items-start justify-between gap-4 border-b border-black/20 pb-3">
          <div className="max-w-[60%]">
            <div className="text-lg font-bold">{s.seller_name || "Your business name"}</div>
            {s.seller_address && <div className="whitespace-pre-line">{s.seller_address}</div>}
            {s.seller_country && <div>{s.seller_country}</div>}
            <div>{[s.seller_phone, s.seller_email].filter(Boolean).join(" · ")}</div>
            {s.tax_id && <div>Tax ID: {s.tax_id}</div>}
            {s.iec && <div>IEC: {s.iec}</div>}
          </div>
          <div className="text-right">
            <div className="text-xl font-bold tracking-wide">{title}</div>
            <div>No. {inv.number}</div>
            <div>Date: {inv.issued_on}</div>
            {inv.due_on && <div>Due: {inv.due_on}</div>}
            {inv.status === "paid" && <div className="mt-1 font-bold text-green-700">PAID</div>}
          </div>
        </header>

        <section className="border-b border-black/20 py-3">
          <div className="text-[11px] font-semibold uppercase text-black/60">Bill to</div>
          {inv.buyer_company && <div className="font-semibold">{inv.buyer_company}</div>}
          {inv.buyer_name && <div className={inv.buyer_company ? "" : "font-semibold"}>{inv.buyer_name}</div>}
          {inv.buyer_address && <div className="whitespace-pre-line">{inv.buyer_address}</div>}
          {inv.buyer_country && <div>{inv.buyer_country}</div>}
          <div>{[inv.buyer_phone, inv.buyer_email].filter(Boolean).join(" · ")}</div>
        </section>

        <table className="mt-3 w-full border-collapse">
          <thead>
            <tr className="border-b border-black/40 text-left text-[11px] uppercase">
              <th className="py-1 pr-2">#</th>
              <th className="py-1 pr-2">Description</th>
              {hasHs && <th className="py-1 pr-2">HS code</th>}
              <th className="py-1 pr-2 text-right">Qty</th>
              <th className="py-1 pr-2 text-right">Unit price</th>
              <th className="py-1 text-right">Amount ({inv.currency})</th>
            </tr>
          </thead>
          <tbody>
            {inv.lines.map((l, i) => (
              <tr key={i} className="border-b border-black/10 align-top">
                <td className="py-1 pr-2">{i + 1}</td>
                <td className="py-1 pr-2">{l.description}</td>
                {hasHs && <td className="py-1 pr-2">{l.hs_code ?? ""}</td>}
                <td className="py-1 pr-2 text-right">
                  {l.qty} {l.unit}
                </td>
                <td className="py-1 pr-2 text-right">{money(l.unit_price)}</td>
                <td className="py-1 text-right">{money(l.amount)}</td>
              </tr>
            ))}
          </tbody>
        </table>

        <div className="ml-auto mt-3 w-full max-w-xs">
          <div className="flex justify-between">
            <span>Subtotal</span>
            <span>{money(inv.subtotal)}</span>
          </div>
          {extras
            .filter(([, v]) => Number(v) > 0)
            .map(([label, v, minus]) => (
              <div key={label} className="flex justify-between">
                <span>{label}</span>
                <span>
                  {minus ? "-" : ""}
                  {money(v)}
                </span>
              </div>
            ))}
          <div className="mt-1 flex justify-between border-t border-black/40 pt-1 text-base font-bold">
            <span>Total {inv.currency}</span>
            <span>{money(inv.total)}</span>
          </div>
        </div>
        <p className="mt-2 text-[12px] italic">{amountInWords(Number(inv.total), inv.currency)}</p>

        {inv.kind === "commercial" && s.lut_arn && (
          <p className="mt-3 text-[12px]">Supply meant for export under LUT without payment of IGST. LUT ARN: {s.lut_arn}</p>
        )}
        {inv.notes && <p className="mt-3 whitespace-pre-line">{inv.notes}</p>}
        {inv.terms && (
          <div className="mt-3">
            <div className="text-[11px] font-semibold uppercase text-black/60">Terms</div>
            <p className="whitespace-pre-line">{inv.terms}</p>
          </div>
        )}
        {s.bank_details && (
          <div className="mt-3">
            <div className="text-[11px] font-semibold uppercase text-black/60">Bank details</div>
            <p className="whitespace-pre-line">{s.bank_details}</p>
          </div>
        )}
        <footer className="mt-6 flex items-end justify-between gap-4">
          <p className="text-[11px] text-black/60">{s.footer ?? ""}</p>
          <div className="text-right text-[12px]">
            <div>For {s.seller_name || "the seller"}</div>
            <div className="mt-8 border-t border-black/40 pt-1">Authorised signatory</div>
          </div>
        </footer>
      </article>
    </div>
  );
}
