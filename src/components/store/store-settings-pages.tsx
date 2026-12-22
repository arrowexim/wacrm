"use client";

// Store settings, Shopify style: Shipping and delivery, Taxes and duties,
// Customer accounts. The live preview uses the same code as the checkout.

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { toast } from "sonner";
import { Briefcase, Globe2, Mail, MapPin, Plus, Receipt, Store, Trash2, Truck, UserRound, Users } from "lucide-react";
import { StorePage, btn, btnPrimary, card, inputCls, muted } from "./store-shell";
import { Pill, storeSend } from "./store-products";
import { Switch } from "@/components/ui/switch";
import { cn } from "@/lib/utils";
import { COUNTRY_CODES } from "@/lib/store/checkout";
import { cleanShipping, cleanTax, dutyRate, rateOptions, taxRegion, type CustomerSettings, type RateKind, type ShippingRate, type ShippingSettings, type ShippingZone, type TaxRegion, type TaxSettings } from "@/lib/store/settings";

interface Account { id: string; email: string; name: string | null; phone: string | null; accepts_marketing: boolean; disabled: boolean; created_at: string; last_login_at: string | null }
interface Trade { id: string; customer_id: string; company: string; business_type: string | null; country: string | null; website: string | null; whatsapp: string | null; volume: string | null; note: string | null; status: "pending" | "approved" | "declined"; discount_pct: number; created_at: string; decided_at: string | null }
interface Data { shipping: ShippingSettings; tax: TaxSettings; customers: CustomerSettings; ready: boolean; accounts: Account[]; mailbox: string | null; wholesale: Trade[] | null }

function useSettings() {
  const [data, setData] = useState<Data | null>(null);
  const load = useCallback(async () => {
    const d = await fetch("/api/site/store-settings").then((r) => r.json()).catch(() => null);
    setData(d);
  }, []);
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- first load
    void load();
  }, [load]);
  return { data, load };
}

function useCountries() {
  return useMemo(() => {
    let names: Intl.DisplayNames | null = null;
    try {
      names = new Intl.DisplayNames(["en"], { type: "region" });
    } catch {
      names = null;
    }
    const list = COUNTRY_CODES.map((c) => ({ code: c, name: names?.of(c) ?? c })).sort((a, b) => a.name.localeCompare(b.name));
    const name = (c: string) => (c === "*" ? "Rest of the world" : list.find((x) => x.code === c)?.name ?? c);
    return { list, name };
  }, []);
}

const money = (n: number) => new Intl.NumberFormat(undefined, { style: "currency", currency: "USD" }).format(n);
const numIn = (v: string) => (v === "" ? null : Number(v));

function NotReady({ ready }: { ready: boolean }) {
  if (ready) return null;
  return (
    <div className={cn(card, "border-amber-300 bg-amber-50 p-4 text-[13px] dark:bg-amber-950/30")}>
      These settings need migration 114. Run <code>supabase/migrations/114_store_settings.sql</code> in the Supabase SQL Editor, then reload.
    </div>
  );
}

function Section({ icon: Icon, title, sub, children, right }: { icon: typeof Truck; title: string; sub?: string; children: React.ReactNode; right?: React.ReactNode }) {
  return (
    <section className={cn(card, "flex flex-col gap-4 p-4 sm:p-5")}>
      <div className="flex items-start gap-3">
        <span className="grid size-9 shrink-0 place-items-center rounded-xl bg-[#efe9fb] text-[#4f46e5] dark:bg-white/10 dark:text-white"><Icon className="size-[18px]" /></span>
        <div className="min-w-0 flex-1">
          <h2 className="m-0 text-[15px] font-semibold">{title}</h2>
          {sub && <p className={cn("m-0 text-[12px]", muted)}>{sub}</p>}
        </div>
        {right}
      </div>
      {children}
    </section>
  );
}

/* ============================================================ Shipping */

const newRate = (n: number): ShippingRate => ({ id: `r${Date.now().toString(36)}${n}`, name: "Standard", kind: "flat", price: 20, per_kg: 0, min_subtotal: null, max_subtotal: null, free_over: null, days: "7-10 days" });

export function StoreShipping() {
  const { data, load } = useSettings();
  const { list, name } = useCountries();
  const [s, setS] = useState<ShippingSettings | null>(null);
  const [saving, setSaving] = useState(false);
  const [test, setTest] = useState({ country: "US", value: "200", kg: "1" });
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- copy loaded settings into the form
    if (data && !s) setS(data.shipping);
  }, [data, s]);

  if (!data || !s) return <StorePage title="Shipping and delivery" narrow><p className={cn("text-[13px]", muted)}>Loading…</p></StorePage>;
  const setZone = (i: number, p: Partial<ShippingZone>) => setS({ ...s, zones: s.zones.map((z, j) => (j === i ? { ...z, ...p } : z)) });
  const setRate = (zi: number, ri: number, p: Partial<ShippingRate>) => setZone(zi, { rates: s.zones[zi].rates.map((r, j) => (j === ri ? { ...r, ...p } : r)) });
  const used = new Set(s.zones.flatMap((z) => z.countries));
  const hasWorld = used.has("*");
  const preview = rateOptions(cleanShipping(s), test.country, Number(test.value) || 0, Number(test.kg) || 1);

  async function save() {
    setSaving(true);
    const d = await storeSend("/api/site/store-settings", { shipping: s });
    setSaving(false);
    if (d) {
      toast.success("Shipping saved");
      setS(null);
      void load();
    }
  }

  return (
    <StorePage title="Shipping and delivery" sub="Where you ship, what it costs and how long it takes. Buyers see the rates for their country at checkout." narrow actions={<button type="button" className={btnPrimary} onClick={save} disabled={saving}>{saving ? "Saving…" : "Save"}</button>}>
      <NotReady ready={data.ready} />

      {s.zones.map((z, zi) => (
        <Section
          key={z.id}
          icon={Globe2}
          title={z.name || "Zone"}
          sub={z.countries.includes("*") ? "Every country not in another zone" : `${z.countries.length} countr${z.countries.length === 1 ? "y" : "ies"}`}
          right={<button type="button" className="grid size-8 place-items-center rounded-lg text-red-600 hover:bg-red-50" onClick={() => setS({ ...s, zones: s.zones.filter((_, j) => j !== zi) })} aria-label="Delete zone"><Trash2 className="size-4" /></button>}
        >
          <label className="flex flex-col gap-1 text-[13px] font-medium">Zone name<input value={z.name} onChange={(e) => setZone(zi, { name: e.target.value })} className={inputCls} /></label>
          <div className="flex flex-col gap-2">
            <span className="text-[13px] font-medium">Countries</span>
            <div className="flex flex-wrap gap-1.5">
              {z.countries.map((c) => (
                <span key={c} className="inline-flex items-center gap-1 rounded-full bg-[#f1edf8] px-2.5 py-1 text-[12px] dark:bg-white/10">
                  {name(c)}
                  <button type="button" aria-label={`Remove ${name(c)}`} onClick={() => setZone(zi, { countries: z.countries.filter((x) => x !== c) })} className="text-[#6b6280]">×</button>
                </span>
              ))}
            </div>
            {!z.countries.includes("*") && (
              <div className="flex flex-wrap gap-2">
                <select value="" onChange={(e) => e.target.value && setZone(zi, { countries: [...z.countries, e.target.value] })} className={cn(inputCls, "w-auto")} aria-label="Add a country">
                  <option value="">Add a country…</option>
                  {list.filter((c) => !used.has(c.code)).map((c) => <option key={c.code} value={c.code}>{c.name}</option>)}
                </select>
                {!hasWorld && !z.countries.length && <button type="button" className={btn} onClick={() => setZone(zi, { countries: ["*"] })}>Rest of the world</button>}
              </div>
            )}
          </div>

          <div className="flex flex-col gap-2">
            <span className="text-[13px] font-medium">Rates</span>
            {z.rates.map((r, ri) => (
              <div key={r.id} className="grid grid-cols-2 gap-2 rounded-xl border border-black/10 p-3 sm:grid-cols-6 dark:border-white/15">
                <label className="col-span-2 flex flex-col gap-1 text-[12px]">Name<input value={r.name} onChange={(e) => setRate(zi, ri, { name: e.target.value })} className={inputCls} placeholder="Express (DHL / FedEx)" /></label>
                <label className="flex flex-col gap-1 text-[12px]">Type
                  <select value={r.kind} onChange={(e) => setRate(zi, ri, { kind: e.target.value as RateKind })} className={inputCls}>
                    <option value="flat">Flat</option><option value="weight">By weight</option><option value="free">Free</option>
                  </select>
                </label>
                {r.kind !== "free" && <label className="flex flex-col gap-1 text-[12px]">{r.kind === "weight" ? "First kg $" : "Price $"}<input inputMode="decimal" value={r.price} onChange={(e) => setRate(zi, ri, { price: Number(e.target.value) || 0 })} className={inputCls} /></label>}
                {r.kind === "weight" && <label className="flex flex-col gap-1 text-[12px]">Each extra kg $<input inputMode="decimal" value={r.per_kg} onChange={(e) => setRate(zi, ri, { per_kg: Number(e.target.value) || 0 })} className={inputCls} /></label>}
                <label className="flex flex-col gap-1 text-[12px]">Delivery time<input value={r.days} onChange={(e) => setRate(zi, ri, { days: e.target.value })} className={inputCls} placeholder="5-7 days" /></label>
                {r.kind !== "free" && <label className="flex flex-col gap-1 text-[12px]">Free over $<input inputMode="decimal" value={r.free_over ?? ""} onChange={(e) => setRate(zi, ri, { free_over: numIn(e.target.value) })} className={inputCls} placeholder="—" /></label>}
                <label className="flex flex-col gap-1 text-[12px]">Order at least $<input inputMode="decimal" value={r.min_subtotal ?? ""} onChange={(e) => setRate(zi, ri, { min_subtotal: numIn(e.target.value) })} className={inputCls} placeholder="—" /></label>
                <label className="flex flex-col gap-1 text-[12px]">Order at most $<input inputMode="decimal" value={r.max_subtotal ?? ""} onChange={(e) => setRate(zi, ri, { max_subtotal: numIn(e.target.value) })} className={inputCls} placeholder="—" /></label>
                <div className="flex items-end justify-end">
                  <button type="button" className="grid size-9 place-items-center rounded-lg text-red-600 hover:bg-red-50" onClick={() => setZone(zi, { rates: z.rates.filter((_, j) => j !== ri) })} aria-label="Delete rate"><Trash2 className="size-4" /></button>
                </div>
              </div>
            ))}
            <button type="button" className={cn(btn, "w-fit")} onClick={() => setZone(zi, { rates: [...z.rates, newRate(z.rates.length)] })}><Plus className="size-4" /> Add rate</button>
          </div>
        </Section>
      ))}
      <button type="button" className={cn(btn, "w-fit")} onClick={() => setS({ ...s, zones: [...s.zones, { id: `z${Date.now().toString(36)}`, name: hasWorld ? "New zone" : "Rest of the world", countries: hasWorld ? [] : ["*"], rates: [newRate(0)] }] })}>
        <Plus className="size-4" /> Add shipping zone
      </button>

      <Section icon={Store} title="Local pickup" sub="Buyers collect the order themselves, free." right={<Switch checked={s.pickup.enabled} onCheckedChange={(v: boolean) => setS({ ...s, pickup: { ...s.pickup, enabled: v } })} aria-label="Local pickup" />}>
        {s.pickup.enabled && (
          <div className="grid gap-3 sm:grid-cols-2">
            <label className="flex flex-col gap-1 text-[13px] font-medium">Name at checkout<input value={s.pickup.name} onChange={(e) => setS({ ...s, pickup: { ...s.pickup, name: e.target.value } })} className={inputCls} /></label>
            <label className="flex flex-col gap-1 text-[13px] font-medium">Pickup note<input value={s.pickup.note} onChange={(e) => setS({ ...s, pickup: { ...s.pickup, note: e.target.value } })} className={inputCls} placeholder="Ready in 2 days, 10am-6pm" /></label>
            <label className="flex flex-col gap-1 text-[13px] font-medium sm:col-span-2">Address<input value={s.pickup.address} onChange={(e) => setS({ ...s, pickup: { ...s.pickup, address: e.target.value } })} className={inputCls} /></label>
          </div>
        )}
      </Section>

      <Section icon={Truck} title="Processing and fees">
        <div className="grid gap-3 sm:grid-cols-3">
          <label className="flex flex-col gap-1 text-[13px] font-medium">Ready to ship in<input value={s.processing} onChange={(e) => setS({ ...s, processing: e.target.value })} className={inputCls} placeholder="3-4 working days" /></label>
          <label className="flex flex-col gap-1 text-[13px] font-medium">Payment fee %<input inputMode="decimal" value={s.fee_pct} onChange={(e) => setS({ ...s, fee_pct: Number(e.target.value) || 0 })} className={inputCls} /></label>
          <label className="flex flex-col gap-1 text-[13px] font-medium">Fee name<input value={s.fee_label} onChange={(e) => setS({ ...s, fee_label: e.target.value })} className={inputCls} /></label>
        </div>
        <p className={cn("m-0 text-[12px]", muted)}>Set the payment fee to 0 to stop charging it.</p>
        <label className="flex items-start gap-2 text-[13px]">
          <input type="checkbox" checked={!!s.volume_discounts} onChange={(e) => setS({ ...s, volume_discounts: e.target.checked })} className="mt-0.5 size-4" />
          <span><span className="font-medium">Bulk discount</span><span className={cn("block text-[12px]", muted)}>3% off at 10 pieces, 6% at 25, 10% at 50 and 15% at 100, on any mix of products.</span></span>
        </label>
      </Section>

      <Section icon={MapPin} title="Test a checkout" sub="What a buyer sees, with the settings above (before saving too).">
        <div className="grid gap-3 sm:grid-cols-3">
          <label className="flex flex-col gap-1 text-[13px] font-medium">Country
            <select value={test.country} onChange={(e) => setTest({ ...test, country: e.target.value })} className={inputCls}>{list.map((c) => <option key={c.code} value={c.code}>{c.name}</option>)}</select>
          </label>
          <label className="flex flex-col gap-1 text-[13px] font-medium">Order value $<input inputMode="decimal" value={test.value} onChange={(e) => setTest({ ...test, value: e.target.value })} className={inputCls} /></label>
          <label className="flex flex-col gap-1 text-[13px] font-medium">Weight kg<input inputMode="decimal" value={test.kg} onChange={(e) => setTest({ ...test, kg: e.target.value })} className={inputCls} /></label>
        </div>
        {preview.length ? (
          <ul className="m-0 flex list-none flex-col gap-1.5 p-0">
            {preview.map((r) => (
              <li key={r.id} className="flex items-center justify-between rounded-lg bg-[#faf8fd] px-3 py-2 text-[13px] dark:bg-white/5">
                <span><b>{r.name}</b> <span className={muted}>· {r.days}</span></span>
                <span className="font-semibold tabular-nums">{r.price > 0 ? money(r.price) : "Free"}</span>
              </li>
            ))}
          </ul>
        ) : (
          <p className="m-0 rounded-lg bg-red-50 p-3 text-[13px] text-red-700">No rate ships to {name(test.country)}. Buyers there can&apos;t check out.</p>
        )}
      </Section>
    </StorePage>
  );
}

/* ============================================================ Taxes */

const PRESETS: { label: string; regions: TaxRegion[] }[] = [
  { label: "UK VAT 20%", regions: [{ country: "GB", state: "", rate: 20, name: "VAT" }] },
  { label: "EU VAT (main countries)", regions: [["DE", 19], ["FR", 20], ["IT", 22], ["ES", 21], ["NL", 21], ["IE", 23], ["BE", 21], ["PT", 23], ["AT", 20], ["SE", 25]].map(([c, r]) => ({ country: c as string, state: "", rate: r as number, name: "VAT" })) },
  { label: "Australia GST 10%", regions: [{ country: "AU", state: "", rate: 10, name: "GST" }] },
  { label: "New Zealand GST 15%", regions: [{ country: "NZ", state: "", rate: 15, name: "GST" }] },
  { label: "Canada GST 5%", regions: [{ country: "CA", state: "", rate: 5, name: "GST" }] },
];

export function StoreTaxes() {
  const { data, load } = useSettings();
  const { list, name } = useCountries();
  const [t, setT] = useState<TaxSettings | null>(null);
  const [saving, setSaving] = useState(false);
  const [test, setTest] = useState({ country: "GB", state: "", value: "200", ship: "59" });
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- copy loaded settings into the form
    if (data && !t) setT(data.tax);
  }, [data, t]);
  if (!data || !t) return <StorePage title="Taxes and duties" narrow><p className={cn("text-[13px]", muted)}>Loading…</p></StorePage>;
  const setRegion = (i: number, p: Partial<TaxRegion>) => setT({ ...t, regions: t.regions.map((r, j) => (j === i ? { ...r, ...p } : r)) });
  const clean = cleanTax(t);
  const region = taxRegion(clean, test.country, test.state);
  const goods = Number(test.value) || 0;
  const ship = Number(test.ship) || 0;
  const base = goods + (clean.on_shipping ? ship : 0);
  const rate = region?.rate ?? 0;
  const tax = rate ? (clean.prices_include ? base - base / (1 + rate / 100) : (base * rate) / 100) : 0;
  const duty = (goods * dutyRate(clean, test.country)) / 100;

  async function save() {
    setSaving(true);
    const d = await storeSend("/api/site/store-settings", { tax: t });
    setSaving(false);
    if (d) {
      toast.success("Taxes and duties saved");
      setT(null);
      void load();
    }
  }

  return (
    <StorePage title="Taxes and duties" sub="Charge sales tax / VAT / GST where you must, and tell buyers who pays import duties." narrow actions={<button type="button" className={btnPrimary} onClick={save} disabled={saving}>{saving ? "Saving…" : "Save"}</button>}>
      <NotReady ready={data.ready} />
      <Section icon={Receipt} title="Collect tax" sub="Only where you're registered to collect it. Rates are your responsibility: check them with your accountant." right={<Switch checked={t.enabled} onCheckedChange={(v: boolean) => setT({ ...t, enabled: v })} aria-label="Collect tax" />}>
        {t.enabled && (
          <>
            <label className="flex items-center gap-3 text-[13px]"><span className="flex-1">My prices already include tax (common in the UK, EU and Australia)</span><Switch checked={t.prices_include} onCheckedChange={(v: boolean) => setT({ ...t, prices_include: v })} aria-label="Prices include tax" /></label>
            <label className="flex items-center gap-3 text-[13px]"><span className="flex-1">Charge tax on shipping too</span><Switch checked={t.on_shipping} onCheckedChange={(v: boolean) => setT({ ...t, on_shipping: v })} aria-label="Tax on shipping" /></label>
            <div className="flex flex-col gap-2">
              <span className="text-[13px] font-medium">Tax regions</span>
              {t.regions.length === 0 && <p className={cn("m-0 text-[12px]", muted)}>No regions yet: no tax is charged anywhere.</p>}
              {t.regions.map((r, i) => (
                <div key={i} className="grid grid-cols-2 gap-2 sm:grid-cols-[1.4fr_1fr_1fr_0.7fr_auto]">
                  <select value={r.country} onChange={(e) => setRegion(i, { country: e.target.value })} className={inputCls} aria-label="Country">{list.map((c) => <option key={c.code} value={c.code}>{c.name}</option>)}</select>
                  <input value={r.state} onChange={(e) => setRegion(i, { state: e.target.value })} className={inputCls} placeholder="State (optional)" aria-label="State" />
                  <input value={r.name} onChange={(e) => setRegion(i, { name: e.target.value })} className={inputCls} placeholder="VAT" aria-label="Tax name" />
                  <input inputMode="decimal" value={r.rate} onChange={(e) => setRegion(i, { rate: Number(e.target.value) || 0 })} className={inputCls} aria-label="Rate %" />
                  <button type="button" className="grid size-9 place-items-center rounded-lg text-red-600 hover:bg-red-50" onClick={() => setT({ ...t, regions: t.regions.filter((_, j) => j !== i) })} aria-label="Delete region"><Trash2 className="size-4" /></button>
                </div>
              ))}
              <div className="flex flex-wrap gap-2">
                <button type="button" className={btn} onClick={() => setT({ ...t, regions: [...t.regions, { country: "US", state: "", rate: 0, name: "Sales tax" }] })}><Plus className="size-4" /> Add region</button>
                {PRESETS.map((p) => (
                  <button key={p.label} type="button" className={btn} onClick={() => setT({ ...t, regions: [...t.regions.filter((r) => !p.regions.some((x) => x.country === r.country && !r.state)), ...p.regions] })}>{p.label}</button>
                ))}
              </div>
              <p className={cn("m-0 text-[11px]", muted)}>Presets use standard rates as a starting point; reduced rates and recent changes are not included.</p>
            </div>
          </>
        )}
      </Section>

      <Section icon={Globe2} title="Import duties" sub="Charged by the buyer's country when an international parcel arrives.">
        <div className="grid gap-2 sm:grid-cols-2">
          {([["ddu", "Buyer pays on delivery (DDU)", "Most common for small exporters. We show the buyer a clear note."], ["ddp", "Collect at checkout (DDP)", "Estimated duty is added to the order; you pay the courier's duty bill."]] as const).map(([m, label, text]) => (
            <label key={m} className={cn("flex cursor-pointer flex-col gap-1 rounded-xl border p-3 text-[13px]", t.duties.mode === m ? "border-[#4f46e5] bg-[#f6f3ff] dark:bg-white/5" : "border-black/10 dark:border-white/15")}>
              <span className="flex items-center gap-2 font-semibold"><input type="radio" name="duties" checked={t.duties.mode === m} onChange={() => setT({ ...t, duties: { ...t.duties, mode: m } })} />{label}</span>
              <span className={muted}>{text}</span>
            </label>
          ))}
        </div>
        {t.duties.mode === "ddu" ? (
          <label className="flex flex-col gap-1 text-[13px] font-medium">Note shown at checkout<textarea rows={2} value={t.duties.note} onChange={(e) => setT({ ...t, duties: { ...t.duties, note: e.target.value } })} className={cn(inputCls, "py-2")} /></label>
        ) : (
          <div className="flex flex-col gap-2">
            <label className="flex items-center gap-3 text-[13px]"><span className="flex-1">Default duty % (all other countries)</span><input inputMode="decimal" value={t.duties.default_rate} onChange={(e) => setT({ ...t, duties: { ...t.duties, default_rate: Number(e.target.value) || 0 } })} className={cn(inputCls, "max-w-[100px]")} /></label>
            {t.duties.rates.map((r, i) => (
              <div key={i} className="flex gap-2">
                <select value={r.country} onChange={(e) => setT({ ...t, duties: { ...t.duties, rates: t.duties.rates.map((x, j) => (j === i ? { ...x, country: e.target.value } : x)) } })} className={inputCls} aria-label="Country">{list.map((c) => <option key={c.code} value={c.code}>{c.name}</option>)}</select>
                <input inputMode="decimal" value={r.rate} onChange={(e) => setT({ ...t, duties: { ...t.duties, rates: t.duties.rates.map((x, j) => (j === i ? { ...x, rate: Number(e.target.value) || 0 } : x)) } })} className={cn(inputCls, "max-w-[100px]")} aria-label="Duty %" />
                <button type="button" className="grid size-9 shrink-0 place-items-center rounded-lg text-red-600 hover:bg-red-50" onClick={() => setT({ ...t, duties: { ...t.duties, rates: t.duties.rates.filter((_, j) => j !== i) } })} aria-label="Delete"><Trash2 className="size-4" /></button>
              </div>
            ))}
            <button type="button" className={cn(btn, "w-fit")} onClick={() => setT({ ...t, duties: { ...t.duties, rates: [...t.duties.rates, { country: "US", rate: 0 }] } })}><Plus className="size-4" /> Country duty rate</button>
          </div>
        )}
      </Section>

      <Section icon={MapPin} title="Test a checkout" sub="Before or after saving.">
        <div className="grid gap-3 sm:grid-cols-4">
          <label className="flex flex-col gap-1 text-[13px] font-medium">Country<select value={test.country} onChange={(e) => setTest({ ...test, country: e.target.value })} className={inputCls}>{list.map((c) => <option key={c.code} value={c.code}>{c.name}</option>)}</select></label>
          <label className="flex flex-col gap-1 text-[13px] font-medium">State<input value={test.state} onChange={(e) => setTest({ ...test, state: e.target.value })} className={inputCls} /></label>
          <label className="flex flex-col gap-1 text-[13px] font-medium">Goods $<input inputMode="decimal" value={test.value} onChange={(e) => setTest({ ...test, value: e.target.value })} className={inputCls} /></label>
          <label className="flex flex-col gap-1 text-[13px] font-medium">Shipping $<input inputMode="decimal" value={test.ship} onChange={(e) => setTest({ ...test, ship: e.target.value })} className={inputCls} /></label>
        </div>
        <div className="rounded-lg bg-[#faf8fd] p-3 text-[13px] dark:bg-white/5">
          {region ? (
            <p className="m-0">{clean.prices_include ? "Included" : "Added"}: <b>{region.name} {region.rate}% = {money(Math.round(tax * 100) / 100)}</b> for {name(test.country)}{region.state ? ` (${region.state})` : ""}</p>
          ) : (
            <p className="m-0">No tax for {name(test.country)}.</p>
          )}
          <p className="m-0">{clean.duties.mode === "ddp" ? <>Duties collected now: <b>{money(Math.round(duty * 100) / 100)}</b></> : <>Duties: paid by the buyer on delivery.</>}</p>
        </div>
      </Section>
    </StorePage>
  );
}

/* ============================================================ Customer accounts */

export function StoreCustomerAccounts() {
  const { data, load } = useSettings();
  const [c, setC] = useState<CustomerSettings | null>(null);
  const [saving, setSaving] = useState(false);
  const [storeUrl, setStoreUrl] = useState<string | null>(null);
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- copy loaded settings into the form
    if (data && !c) setC(data.customers);
  }, [data, c]);
  useEffect(() => {
    fetch("/api/catalogue").then((r) => r.json()).then((d) => { const tk = d?.link?.token ?? d?.token; if (tk) setStoreUrl(`/c/${tk}/account`); }).catch(() => {});
  }, []);
  if (!data || !c) return <StorePage title="Customer accounts" narrow><p className={cn("text-[13px]", muted)}>Loading…</p></StorePage>;

  async function save() {
    setSaving(true);
    const d = await storeSend("/api/site/store-settings", { customers: c });
    setSaving(false);
    if (d) {
      toast.success("Customer accounts saved");
      setC(null);
      void load();
    }
  }
  async function toggle(a: Account) {
    const d = await storeSend("/api/site/store-settings", { disable: a.id, value: !a.disabled });
    if (d) {
      toast.success(a.disabled ? "Account turned on" : "Account turned off");
      void load();
    }
  }

  return (
    <StorePage title="Customer accounts" sub="Buyers sign in with a code sent to their email: no passwords. They see their orders and check out faster." narrow actions={<button type="button" className={btnPrimary} onClick={save} disabled={saving}>{saving ? "Saving…" : "Save"}</button>}>
      <NotReady ready={data.ready} />
      {!data.mailbox && (c.mode !== "off" || c.wholesale.on) && (
        <div className={cn(card, "flex items-center gap-3 border-amber-300 bg-amber-50 p-4 text-[13px] dark:bg-amber-950/30")}>
          <Mail className="size-4 shrink-0" />
          <span className="flex-1">Sign-in codes are emailed from your own mailbox. Connect one first.</span>
          <Link href="/mail" className={btn}>Connect mailbox</Link>
        </div>
      )}
      <Section icon={UserRound} title="Accounts on your store">
        <div className="grid gap-2">
          {([["off", "Off", "Buyers check out as guests. No sign-in link."], ["optional", "Optional", "Buyers can sign in to see orders and fill checkout in one tap, or check out as a guest."], ["required", "Required", "Buyers must sign in before they pay. Good for wholesale-only stores."]] as const).map(([m, label, text]) => (
            <label key={m} className={cn("flex cursor-pointer items-start gap-3 rounded-xl border p-3 text-[13px]", c.mode === m ? "border-[#4f46e5] bg-[#f6f3ff] dark:bg-white/5" : "border-black/10 dark:border-white/15")}>
              <input type="radio" name="mode" className="mt-1" checked={c.mode === m} onChange={() => setC({ ...c, mode: m })} />
              <span><b className="block">{label}</b><span className={muted}>{text}</span></span>
            </label>
          ))}
        </div>
        {c.mode !== "off" && (
          <>
            <label className="flex flex-col gap-1 text-[13px] font-medium">Sign-in message<input value={c.welcome} onChange={(e) => setC({ ...c, welcome: e.target.value })} className={inputCls} /></label>
            <label className="flex items-center gap-3 text-[13px]"><span className="flex-1">Tick &quot;Email me news and offers&quot; for new accounts</span><Switch checked={c.marketing_default} onCheckedChange={(v: boolean) => setC({ ...c, marketing_default: v })} aria-label="Marketing default" /></label>
            {storeUrl && <p className={cn("m-0 text-[12px]", muted)}>Buyers&apos; account page: <a href={storeUrl} target="_blank" rel="noreferrer" className="font-medium text-[#4f46e5]">{storeUrl}</a> (on your own domain: /account). Checkout shows a sign-in link too.</p>}
          </>
        )}
      </Section>

      <Section icon={Briefcase} title="Wholesale buyers" sub="Trade buyers apply on your store's wholesale page. You approve them here and set their discount; only approved buyers see wholesale prices, and checkout charges them." right={<Switch checked={c.wholesale.on} onCheckedChange={(v: boolean) => setC({ ...c, wholesale: { ...c.wholesale, on: v } })} aria-label="Wholesale page" />}>
        {c.wholesale.on && (
          <>
            <label className="flex flex-col gap-1 text-[13px] font-medium">Line on the wholesale page<textarea rows={2} value={c.wholesale.intro} onChange={(e) => setC({ ...c, wholesale: { ...c.wholesale, intro: e.target.value } })} className={inputCls} /></label>
            <label className="flex items-center gap-3 text-[13px] font-medium"><span className="flex-1">Starting discount when you approve a buyer</span><input type="number" min={0} max={90} step={0.5} value={c.wholesale.discount} onChange={(e) => setC({ ...c, wholesale: { ...c.wholesale, discount: Number(e.target.value) } })} className={cn(inputCls, "w-24")} /> %</label>
            {storeUrl && <p className={cn("m-0 text-[12px]", muted)}>Wholesale page: <a href={storeUrl.replace(/\/account$/, "/wholesale")} target="_blank" rel="noreferrer" className="font-medium text-[#4f46e5]">{storeUrl.replace(/\/account$/, "/wholesale")}</a> (on your own domain: /wholesale). Buyers sign in with an email code, so connect a mailbox. Save to apply.</p>}
          </>
        )}
        {data.wholesale === null ? (
          <p className={cn("m-0 rounded-xl border border-amber-300 bg-amber-50 p-3 text-[13px] dark:bg-amber-950/30")}>Run <code>supabase/migrations/129_store_wholesale.sql</code> in the Supabase SQL Editor, then reload.</p>
        ) : data.wholesale.length > 0 && (
          <ul className="m-0 flex list-none flex-col divide-y divide-black/[0.06] p-0 dark:divide-white/10">
            {data.wholesale.map((w) => <TradeRow key={w.id} w={w} email={data.accounts.find((a) => a.id === w.customer_id)?.email ?? ""} start={c.wholesale.discount} done={() => void load()} />)}
          </ul>
        )}
      </Section>

      <Section icon={Users} title={`Customer accounts (${data.accounts.length})`} sub="Everyone who has signed in to your store.">
        {data.accounts.length === 0 ? (
          <p className={cn("m-0 text-[13px]", muted)}>No accounts yet.</p>
        ) : (
          <ul className="m-0 flex list-none flex-col divide-y divide-black/[0.06] p-0 dark:divide-white/10">
            {data.accounts.map((a) => (
              <li key={a.id} className="flex flex-wrap items-center gap-3 py-2.5 text-[13px]">
                <span className="min-w-0 flex-1">
                  <span className="block font-medium">{a.name || a.email}</span>
                  <span className={cn("block text-[12px]", muted)}>{a.email}{a.phone ? ` · ${a.phone}` : ""} · last sign-in {a.last_login_at ? new Date(a.last_login_at).toLocaleDateString() : "never"}</span>
                </span>
                {a.accepts_marketing && <Pill tone="green">Emails OK</Pill>}
                {a.disabled && <Pill tone="grey">Off</Pill>}
                <button type="button" className={btn} onClick={() => toggle(a)}>{a.disabled ? "Turn on" : "Turn off"}</button>
              </li>
            ))}
          </ul>
        )}
      </Section>
    </StorePage>
  );
}

function TradeRow({ w, email, start, done }: { w: Trade; email: string; start: number; done: () => void }) {
  const [pct, setPct] = useState(String(w.status === "approved" ? w.discount_pct : start));
  const [busy, setBusy] = useState(false);
  async function decide(status: Trade["status"]) {
    setBusy(true);
    const d = await storeSend("/api/site/store-settings", { trade: w.id, status, discount: Number(pct) });
    setBusy(false);
    if (d) {
      toast.success(status === "approved" ? `${w.company} approved at ${pct}% off` : status === "declined" ? `${w.company} declined` : "Moved back to waiting");
      done();
    }
  }
  return (
    <li className="flex flex-col gap-2 py-3 text-[13px]">
      <div className="flex flex-wrap items-center gap-2">
        <b className="min-w-0 flex-1">{w.company}</b>
        <Pill tone={w.status === "approved" ? "green" : w.status === "declined" ? "grey" : "yellow"}>{w.status === "approved" ? `Approved · ${w.discount_pct}% off` : w.status === "declined" ? "Declined" : "Waiting"}</Pill>
      </div>
      <span className={cn("text-[12px]", muted)}>
        {[w.business_type, w.country, email, w.whatsapp, w.volume ? `Volume: ${w.volume}` : null].filter(Boolean).join(" · ")}
        {w.website && <> · <a href={w.website} target="_blank" rel="noreferrer noopener" className="text-[#4f46e5]">{w.website.replace(/^https?:\/\//, "")}</a></>}
      </span>
      {w.note && <span className="text-[12px]">“{w.note}”</span>}
      <div className="flex flex-wrap items-center gap-2">
        <label className="flex items-center gap-1 text-[12px]">Discount <input type="number" min={0} max={90} step={0.5} value={pct} onChange={(e) => setPct(e.target.value)} className={cn(inputCls, "w-20")} /> %</label>
        <button type="button" className={btnPrimary} disabled={busy} onClick={() => decide("approved")}>{w.status === "approved" ? "Update" : "Approve"}</button>
        {w.status !== "declined" && <button type="button" className={btn} disabled={busy} onClick={() => decide("declined")}>Decline</button>}
        {w.status !== "pending" && <button type="button" className={btn} disabled={busy} onClick={() => decide("pending")}>Back to waiting</button>}
      </div>
    </li>
  );
}
