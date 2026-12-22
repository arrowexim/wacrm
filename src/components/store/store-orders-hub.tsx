"use client";

// Stores → Orders (every channel in one list), an order's page, and
// Abandoned checkouts (website baskets that went to PayPal but weren't paid).

import Link from "next/link";
import { useMemo, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { toast } from "sonner";
import { Download, Inbox, MapPin, Package, User } from "lucide-react";
import { StoreEmpty, StorePage, btn, btnPrimary, card, inputCls, muted, td, th } from "./store-shell";
import { money, unify, useStoreData, type AnyOrder } from "./store-data";
import { sourceLabel } from "./store-home";
import { Pill, SearchBox, Tabs, csv, download, storeSend, tableStyles } from "./store-products";
import { isAbandoned } from "@/lib/store/order-status";
import { cn } from "@/lib/utils";

type View = "all" | "unfulfilled" | "unpaid" | "done";
const PAID_BY: Record<string, string> = { paypal: "PayPal", stripe: "card (Stripe)", razorpay: "Razorpay", cod: "cash on delivery", manual: "bank / UPI transfer", cashfree: "Cashfree", mollie: "Mollie", flutterwave: "Flutterwave", paystack: "Paystack", airwallex: "Airwallex", checkoutcom: "Checkout.com", adyen: "Adyen", square: "Square", whatsapp: "WhatsApp order" };
const when = (s: string, time = false) => (s ? new Date(s).toLocaleString(undefined, time ? { day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" } : { day: "numeric", month: "short" }) : "");
const label = (s: string) => s.toLowerCase().replace(/_/g, " ");

export function PaymentPill({ o }: { o: AnyOrder }) {
  return <Pill tone={o.paid ? "grey" : "yellow"}>{o.paid ? "Paid" : label(o.payment)}</Pill>;
}
export function FulfilPill({ o }: { o: AnyOrder }) {
  return <Pill tone={o.open ? "yellow" : /deliver|fulfil|ship|complete/i.test(o.fulfillment) ? "grey" : "grey"}>{o.open ? "Unfulfilled" : label(o.fulfillment)}</Pill>;
}

export function StoreOrdersHub() {
  const sp = useSearchParams();
  const router = useRouter();
  const [view, setView] = useState<View>((["all", "unfulfilled", "unpaid", "done"].includes(sp.get("view") ?? "") ? sp.get("view") : "all") as View);
  const { web, market, channels } = useStoreData({ orders: true });
  const [q, setQ] = useState("");
  const [source, setSource] = useState("all");

  const all = useMemo(() => (web && market ? unify(web, market, channels) : null), [web, market, channels]);
  const sources = useMemo(() => Array.from(new Set((all ?? []).map((o) => o.source))), [all]);
  const rows = useMemo(() => {
    if (!all) return null;
    const words = q.toLowerCase().split(/\s+/).filter(Boolean);
    return all
      .filter((o) => (view === "unfulfilled" ? o.open : view === "unpaid" ? !o.paid : view === "done" ? o.paid && !o.open : true))
      .filter((o) => source === "all" || o.source === source)
      .filter((o) => words.every((w) => `${o.number} ${o.buyer} ${o.email ?? ""} ${o.country ?? ""} ${o.items}`.toLowerCase().includes(w)));
  }, [all, view, source, q]);
  const open = all?.filter((o) => o.open).length ?? 0;

  return (
    <StorePage
      title="Orders"
      wide
      actions={
        <button type="button" className={btn} disabled={!rows} onClick={() => download("orders.csv", csv([["Order", "Date", "Buyer", "Email", "Country", "Channel", "Payment", "Fulfilment", "Currency", "Total", "Items"], ...(rows ?? []).map((o) => [o.number, o.when, o.buyer, o.email, o.country, sourceLabel(o.source), o.payment, o.fulfillment, o.currency, o.total, o.items])]))}>
          <Download className="size-4" aria-hidden="true" /> Export
        </button>
      }
    >
      {open > 0 && (
        <button type="button" onClick={() => setView("unfulfilled")} className={cn(card, "flex items-center gap-3 px-4 py-3 text-left text-[13px] hover:bg-[#f8f6fb] dark:hover:bg-[#1d1530]")}>
          <Package className="size-4" aria-hidden="true" />
          <span><b>{open} order{open === 1 ? "" : "s"}</b> to fulfil</span>
        </button>
      )}
      <section className={card}>
        <div className="flex flex-wrap items-center gap-2 border-b border-black/5 p-2 dark:border-white/10">
          <Tabs value={view} onChange={setView} items={[["all", "All"], ["unfulfilled", "Unfulfilled"], ["unpaid", "Unpaid"], ["done", "Fulfilled"]]} />
          <SearchBox value={q} onChange={setQ} placeholder="Search by number, buyer, country or product" />
          <label className="sr-only" htmlFor="order-source">Channel</label>
          <select id="order-source" value={source} onChange={(e) => setSource(e.target.value)} className="min-h-8 rounded-lg border border-black/10 bg-white px-2 text-[13px] dark:border-white/15 dark:bg-[#221a35]">
            <option value="all">All channels</option>
            {sources.map((s) => (
              <option key={s} value={s}>{sourceLabel(s)}</option>
            ))}
          </select>
        </div>
        {!rows ? (
          <p className={cn("p-6 text-[13px]", muted)}>Loading…</p>
        ) : rows.length === 0 && (all?.length ?? 0) === 0 ? (
          <StoreEmpty
            icon={Inbox}
            title="Your orders will show here"
            text="Orders from your online store and connected marketplaces land here. Mark them paid, add tracking and fulfil them in one place."
            action={{ label: "Set up payments", href: "/store/payments" }}
            secondary={{ label: "Connect a marketplace", href: "/store/marketplaces" }}
          />
        ) : rows.length === 0 ? (
          <div className="flex flex-col items-center gap-2 p-12 text-center">
            <Inbox className="size-8 text-[#8a80a0]" aria-hidden="true" />
            <p className={cn("text-[13px]", muted)}>No orders here. Try another tab or search.</p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[860px]">
              <thead className={tableStyles.thead}>
                <tr>
                  <th scope="col" className={th}>Order</th>
                  <th scope="col" className={th}>Date</th>
                  <th scope="col" className={th}>Customer</th>
                  <th scope="col" className={th}>Channel</th>
                  <th scope="col" className={cn(th, "text-right")}>Total</th>
                  <th scope="col" className={th}>Payment status</th>
                  <th scope="col" className={th}>Fulfilment status</th>
                  <th scope="col" className={th}>Items</th>
                </tr>
              </thead>
              <tbody>
                {rows.slice(0, 500).map((o) => (
                  <tr key={o.key} onClick={() => router.push(`/store/orders/${o.key}`)} className={cn("cursor-pointer", tableStyles.trow)}>
                    <th scope="row" className={cn(td, "text-left")}>
                      <Link href={`/store/orders/${o.key}`} onClick={(e) => e.stopPropagation()} className="font-semibold hover:underline">{o.number}</Link>
                    </th>
                    <td className={cn(td, muted, "whitespace-nowrap")}>{when(o.when)}</td>
                    <td className={cn(td, "max-w-[14rem] truncate")}>{o.buyer}</td>
                    <td className={td}>{sourceLabel(o.source)}</td>
                    <td className={cn(td, "text-right tabular-nums")}>{money(o.total, o.currency)}</td>
                    <td className={td}><PaymentPill o={o} /></td>
                    <td className={td}><FulfilPill o={o} /></td>
                    <td className={cn(td, muted, "max-w-[16rem] truncate")} title={o.items}>{o.items}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            {rows.length > 500 && <p className={cn("border-t border-black/5 p-3 text-center text-[12px]", muted)}>Showing the newest 500 of {rows.length}.</p>}
          </div>
        )}
      </section>
    </StorePage>
  );
}

export function StoreOrderPage({ id }: { id: string }) {
  const { web, market, channels, reload } = useStoreData({ orders: true });
  const isWeb = id.startsWith("w-");
  const raw = id.slice(2);
  const all = useMemo(() => (web && market ? unify(web, market, channels) : null), [web, market, channels]);
  const o = all?.find((x) => x.key === id);
  const w = isWeb ? web?.find((x) => x.id === raw) : undefined;
  const m = !isWeb ? market?.find((x) => x.id === raw) : undefined;
  const channel = m ? channels.find((c) => c.id === m.channel_id) : undefined;
  const [fulfil, setFulfil] = useState<string | null>(null);
  const [tracking, setTracking] = useState<string | null>(null);

  if (!web || !market) return <StorePage title="Order" back="/store/orders"><p className={cn("text-[13px]", muted)}>Loading…</p></StorePage>;
  if (!o && !w) return <StorePage title="Order not found" back="/store/orders"><p className={cn("text-[13px]", muted)}>It may be an unpaid checkout. See Abandoned carts.</p></StorePage>;

  const number = w?.number ?? o?.number ?? "";
  const ship = w?.ship_to;
  async function markPaid() {
    if (!w || !confirm(`Mark order ${w.number} as paid? Do this only when the money is in your account.`)) return;
    if (await storeSend(`/api/site/orders/${w.id}`, { action: "mark-paid" })) {
      toast.success("Marked as paid");
      void reload();
    }
  }

  async function close(action: "cancel" | "refund") {
    if (!w) return;
    const paid = w.status === "paid";
    const back = paid ? " Counted products go back into stock." : "";
    const money = paid ? " This does not send money back: do that where you were paid." : "";
    if (!confirm(`${action === "refund" ? `Mark order ${w.number} as refunded?` : `Cancel order ${w.number}?`}${back}${money}`)) return;
    if (await storeSend(`/api/site/orders/${w.id}`, { action })) {
      toast.success(action === "refund" ? "Marked as refunded" : "Order cancelled");
      void reload();
    }
  }

  async function saveWeb() {
    if (!w) return;
    const body: Record<string, unknown> = {};
    if (fulfil !== null) body.fulfillment = fulfil;
    if (tracking !== null) body.tracking = tracking;
    if (await storeSend(`/api/site/orders/${w.id}`, body)) {
      toast.success("Order updated");
      setFulfil(null);
      setTracking(null);
      void reload();
    }
  }

  return (
    <StorePage title={number} back="/store/orders" wide sub={o ? `${when(o.when, true)} · ${sourceLabel(o.source)}${channel ? ` (${channel.name})` : ""}` : undefined}>
      <div className="flex flex-wrap gap-2">
        {o && <PaymentPill o={o} />}
        {o && <FulfilPill o={o} />}
      </div>
      <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_320px]">
        <div className="flex min-w-0 flex-col gap-4">
          <section className={card}>
            <div className="flex items-center gap-2 border-b border-black/5 px-4 py-3 dark:border-white/10">
              <Pill tone={o?.open ? "yellow" : "grey"}>{o?.open ? "Unfulfilled" : label(o?.fulfillment ?? "")}</Pill>
            </div>
            <ul className="divide-y divide-black/5 dark:divide-white/10">
              {w
                ? w.lines.map((l, i) => (
                    <li key={i} className="flex items-center justify-between gap-3 px-4 py-3 text-[13px]">
                      <span>{l.description}</span>
                      <span className="tabular-nums">{l.unitPrice !== undefined ? `${money(l.unitPrice)} × ${l.qty}` : `× ${l.qty}`}</span>
                      <span className="w-24 text-right font-medium tabular-nums">{l.lineTotal !== undefined ? money(l.lineTotal) : ""}</span>
                    </li>
                  ))
                : (m?.items ?? []).map((l, i) => (
                    <li key={i} className="flex items-center justify-between gap-3 px-4 py-3 text-[13px]">
                      <span>{l.name}{l.option ? <span className={muted}> · {l.option}</span> : null}</span>
                      <span className="tabular-nums">× {l.qty}</span>
                    </li>
                  ))}
            </ul>
            {w && (w.status === "paid" || (w.status === "awaiting_payment" && w.provider === "cod")) && (
              <div className="flex flex-wrap items-end gap-2 border-t border-black/5 p-4 dark:border-white/10">
                <label className="flex flex-col gap-1 text-[13px] font-medium">
                  Fulfilment
                  <select value={fulfil ?? w.fulfillment} onChange={(e) => setFulfil(e.target.value)} className={inputCls}>
                    <option value="unfulfilled">Unfulfilled</option>
                    <option value="packed">Packed</option>
                    <option value="shipped">Shipped</option>
                    <option value="delivered">Delivered</option>
                  </select>
                </label>
                <label className="flex min-w-[12rem] flex-1 flex-col gap-1 text-[13px] font-medium">
                  Tracking number
                  <input value={tracking ?? w.tracking ?? ""} onChange={(e) => setTracking(e.target.value)} placeholder="DHL / FedEx tracking" className={inputCls} />
                </label>
                <button type="button" className={btnPrimary} disabled={fulfil === null && tracking === null} onClick={saveWeb}>Save</button>
              </div>
            )}
            {m && <p className={cn("border-t border-black/5 p-4 text-[12px] dark:border-white/10", muted)}>Fulfil this order on {channel?.name ?? sourceLabel(o?.source ?? "")}; OrchidBird keeps it and the stock in step.</p>}
          </section>

          <section className={cn(card, "p-4")}>
            <div className="mb-3 flex items-center gap-2">
              <Pill tone={o?.paid ? "grey" : "yellow"}>{o?.paid ? "Paid" : label(o?.payment ?? "")}</Pill>
              {w?.status === "awaiting_payment" && (
                <button type="button" className={cn(btnPrimary, "ml-auto")} onClick={markPaid}>Mark as paid</button>
              )}
              {w?.status === "paid" && <button type="button" className={cn(btn, "ml-auto")} onClick={() => close("refund")}>Mark as refunded</button>}
              {(w?.status === "paid" || w?.status === "awaiting_payment") && <button type="button" className={btn} onClick={() => close("cancel")}>Cancel order</button>}
            </div>
            <dl className="grid grid-cols-[1fr_auto] gap-x-4 gap-y-1.5 text-[13px]">
              {w ? (
                <>
                  <dt>Subtotal</dt><dd className="m-0 text-right tabular-nums">{money(Number(w.subtotal ?? 0))}</dd>
                  {Number(w.discount ?? 0) > 0 && (<><dt>Discount</dt><dd className="m-0 text-right tabular-nums">−{money(Number(w.discount))}</dd></>)}
                  <dt>Shipping{w.shipping_method ? ` (${w.shipping_method})` : ""}</dt><dd className="m-0 text-right tabular-nums">{money(Number(w.shipping ?? 0))}</dd>
                  {Number(w.tax ?? 0) > 0 && <><dt>Tax{w.tax_included ? " (included)" : ""}</dt><dd className="m-0 text-right tabular-nums">{money(Number(w.tax))}</dd></>}
                  {Number(w.duties ?? 0) > 0 && <><dt>Import duties</dt><dd className="m-0 text-right tabular-nums">{money(Number(w.duties))}</dd></>}
                  <dt>Payment fee</dt><dd className="m-0 text-right tabular-nums">{money(Number(w.fee ?? 0))}</dd>
                  <dt className="font-semibold">Total</dt><dd className="m-0 text-right font-semibold tabular-nums">{money(Number(w.total))}</dd>
                  <dt className={muted}>{w.status === "paid" ? `Paid by ${PAID_BY[w.provider ?? "paypal"]}` : `Payment: ${PAID_BY[w.provider ?? "paypal"]}`}</dt><dd className={cn("m-0 text-right tabular-nums", muted)}>{w.status === "paid" ? money(Number(w.total)) : "—"}</dd>
                </>
              ) : (
                <>
                  <dt className="font-semibold">Total</dt><dd className="m-0 text-right font-semibold tabular-nums">{money(o?.total ?? null, o?.currency)}</dd>
                </>
              )}
            </dl>
          </section>
          {w?.note && <section className={cn(card, "p-4 text-[13px]")}><h2 className="mb-1 font-semibold">Notes</h2><p className="m-0">{w.note}</p></section>}
        </div>

        <aside className="flex flex-col gap-4">
          <section className={cn(card, "flex flex-col gap-2 p-4 text-[13px]")}>
            <h2 className="flex items-center gap-2 font-semibold"><User className="size-4" aria-hidden="true" /> Customer</h2>
            <p className="m-0 font-medium">{o?.buyer ?? w?.buyer_name}</p>
            {(o?.email ?? w?.buyer_email) && <a href={`mailto:${o?.email ?? w?.buyer_email}`} className="text-[#5b3df0] hover:underline dark:text-[#7aa7ff]">{o?.email ?? w?.buyer_email}</a>}
            {(o?.phone ?? w?.buyer_phone) && <span>{o?.phone ?? w?.buyer_phone}</span>}
          </section>
          <section className={cn(card, "flex flex-col gap-2 p-4 text-[13px]")}>
            <h2 className="flex items-center gap-2 font-semibold"><MapPin className="size-4" aria-hidden="true" /> Shipping address</h2>
            {ship?.line1 ? (
              <address className="not-italic leading-5">
                {w?.buyer_name}<br />
                {ship.line1}{ship.line2 ? <><br />{ship.line2}</> : null}<br />
                {[ship.city, ship.state, ship.postcode].filter(Boolean).join(", ")}<br />
                {ship.country}
              </address>
            ) : (
              <p className={cn("m-0", muted)}>{o?.country ? `Country: ${o.country}` : "No address recorded here."}</p>
            )}
          </section>
        </aside>
      </div>
    </StorePage>
  );
}

export function StoreAbandoned() {
  const { web, reload } = useStoreData({ orders: true });
  const rows = useMemo(() => (web ?? []).filter(isAbandoned), [web]);
  async function check(id: string) {
    const d = await storeSend(`/api/site/orders/${id}`, { action: "check" });
    if (d) {
      toast.success(d.status === "paid" ? "Payment confirmed." : `Payment status: ${d.status}`);
      void reload();
    }
  }
  return (
    <StorePage title="Abandoned checkouts" sub="Buyers who started paying on your website but didn't finish. Reach out on WhatsApp or email to win them back." wide>
      <section className={card}>
        {!web ? (
          <p className={cn("p-6 text-[13px]", muted)}>Loading…</p>
        ) : rows.length === 0 ? (
          <p className={cn("p-10 text-center text-[13px]", muted)}>No abandoned checkouts.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[760px]">
              <thead className={tableStyles.thead}>
                <tr>
                  <th scope="col" className={th}>Checkout</th>
                  <th scope="col" className={th}>Date</th>
                  <th scope="col" className={th}>Customer</th>
                  <th scope="col" className={th}>Status</th>
                  <th scope="col" className={cn(th, "text-right")}>Total</th>
                  <th scope="col" className={th}><span className="sr-only">Actions</span></th>
                </tr>
              </thead>
              <tbody>
                {rows.map((o) => (
                  <tr key={o.id} className={tableStyles.trow}>
                    <th scope="row" className={cn(td, "text-left font-semibold")}>{o.number}</th>
                    <td className={cn(td, muted)}>{when(o.created_at, true)}</td>
                    <td className={td}>
                      <div>{o.buyer_name}</div>
                      <div className={cn("text-[12px]", muted)}>{[o.buyer_email, o.buyer_phone].filter(Boolean).join(" · ")}</div>
                    </td>
                    <td className={td}><Pill tone={o.status === "pending" ? "yellow" : o.status === "failed" ? "red" : "grey"}>{o.status === "pending" ? "Not paid" : o.status}</Pill></td>
                    <td className={cn(td, "text-right tabular-nums")}>{money(Number(o.total))}</td>
                    <td className={cn(td, "text-right")}>
                      <span className="flex justify-end gap-2">
                        {o.status === "pending" && <button type="button" className={btn} onClick={() => check(o.id)}>Check payment</button>}
                        {o.buyer_phone && <a className={btn} href={`https://wa.me/${o.buyer_phone.replace(/\D/g, "")}`} target="_blank" rel="noopener noreferrer">WhatsApp</a>}
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </StorePage>
  );
}
