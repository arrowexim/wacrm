"use client";

// Phone Customers: everyone who ordered, from the online store and every
// marketplace, with what they spent. Grouped by email, then phone, then name.

import Link from "next/link";
import { useMemo, useState } from "react";
import { Loader2, Mail, MessageCircle, Phone, Search, Users } from "lucide-react";
import { unify, useStoreData, type AnyOrder } from "@/components/store/store-data";
import { Card, Chips, Empty, Pill, ago, money, SOURCE_LABEL } from "./ui";

export interface Customer { key: string; name: string; email: string | null; phone: string | null; country: string | null; orders: AnyOrder[]; spent: number; last: string; sources: string[] }

export const customerKey = (o: AnyOrder) => (o.email ? `e:${o.email.toLowerCase()}` : o.phone ? `p:${o.phone.replace(/\D/g, "")}` : `n:${o.buyer.toLowerCase()}`)

export function groupCustomers(orders: AnyOrder[]): Customer[] {
  const map = new Map<string, Customer>()
  for (const o of orders) {
    if (!o.buyer || o.buyer === "Buyer") continue
    const k = customerKey(o)
    const c = map.get(k) ?? { key: k, name: o.buyer, email: o.email, phone: o.phone, country: o.country, orders: [], spent: 0, last: "", sources: [] }
    c.orders.push(o)
    if (o.paid && o.currency === "USD") c.spent += Number(o.total ?? 0)
    if ((o.when || "") > c.last) c.last = o.when
    if (!c.sources.includes(o.source)) c.sources.push(o.source)
    c.email ??= o.email
    c.phone ??= o.phone
    c.country ??= o.country
    map.set(k, c)
  }
  return [...map.values()]
}

function useCustomers() {
  const { web, market, channels } = useStoreData({ orders: true })
  return useMemo(() => (web && market ? groupCustomers(unify(web, market, channels)) : null), [web, market, channels])
}

type S = "recent" | "top" | "repeat"

export function ShopCustomers() {
  const all = useCustomers()
  const [s, setS] = useState<S>("recent")
  const [q, setQ] = useState("")
  const list = (all ?? [])
    .filter((c) => s !== "repeat" || c.orders.length > 1)
    .filter((c) => !q || [c.name, c.email, c.phone, c.country].some((x) => (x ?? "").toLowerCase().includes(q.toLowerCase())))
    .sort((a, b) => (s === "top" ? b.spent - a.spent : b.last.localeCompare(a.last)))
  const repeat = (all ?? []).filter((c) => c.orders.length > 1).length
  return (
    <div className="flex flex-col gap-3">
      <div className="grid grid-cols-3 gap-2 text-center">
        <Card className="px-2 py-3"><p className="text-lg font-bold">{all?.length ?? "…"}</p><p className="text-[11px] text-muted-foreground">Customers</p></Card>
        <Card className="px-2 py-3"><p className="text-lg font-bold">{repeat}</p><p className="text-[11px] text-muted-foreground">Ordered again</p></Card>
        <Card className="px-2 py-3"><p className="text-lg font-bold">{all ? money(all.reduce((t, c) => t + c.spent, 0) / Math.max(1, all.length)) : "…"}</p><p className="text-[11px] text-muted-foreground">Avg spent</p></Card>
      </div>
      <label className="flex h-11 items-center gap-2 rounded-2xl border border-border/70 bg-card px-3.5">
        <Search className="size-4 text-muted-foreground" />
        <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search name, email, phone, country" className="min-w-0 flex-1 bg-transparent text-[15px] outline-none" />
      </label>
      <Chips value={s} onChange={setS} options={[["recent", "Recent"], ["top", "Top spenders"], ["repeat", "Repeat", repeat]] as const} />
      {!all && <Loader2 className="mx-auto mt-10 size-6 animate-spin text-muted-foreground" />}
      {all && list.length === 0 && <Empty icon={Users} title="No customers yet" sub="Everyone who orders from your store or marketplaces shows up here." />}
      {list.length > 0 && (
        <Card className="divide-y divide-border/60 overflow-hidden">
          {list.slice(0, 300).map((c) => (
            <Link key={c.key} href={`/app/customers/${encodeURIComponent(c.key)}`} className="flex items-center gap-3 px-4 py-3 active:bg-muted/60">
              <span className="grid size-10 shrink-0 place-items-center rounded-full bg-primary/12 text-sm font-bold text-primary">{c.name.slice(0, 1).toUpperCase()}</span>
              <div className="min-w-0 flex-1">
                <p className="truncate text-[14px] font-semibold">{c.name}</p>
                <p className="truncate text-xs text-muted-foreground">{c.orders.length} order{c.orders.length === 1 ? "" : "s"} · {ago(c.last)}{c.country ? ` · ${c.country}` : ""}</p>
              </div>
              <span className="text-[14px] font-bold">{money(c.spent)}</span>
            </Link>
          ))}
        </Card>
      )}
    </div>
  )
}

export function ShopCustomer({ id }: { id: string }) {
  const all = useCustomers()
  const c = all?.find((x) => x.key === decodeURIComponent(id))
  if (!all) return <Loader2 className="mx-auto mt-10 size-6 animate-spin text-muted-foreground" />
  if (!c) return <Empty icon={Users} title="Customer not found" />
  const wa = c.phone?.replace(/\D/g, "")
  return (
    <div className="flex flex-col gap-3 pb-4">
      <div className="flex flex-col items-center pt-2 text-center">
        <span className="grid size-20 place-items-center rounded-full bg-gradient-to-br from-primary to-fuchsia-500 text-2xl font-bold text-white">{c.name.slice(0, 1).toUpperCase()}</span>
        <h2 className="mt-3 text-xl font-bold">{c.name}</h2>
        <p className="text-sm text-muted-foreground">{c.country ?? ""}{c.country ? " · " : ""}Customer since {new Date(c.orders[c.orders.length - 1]?.when || c.last).toLocaleDateString("en-IN", { month: "short", year: "numeric" })}</p>
        <div className="mt-2 flex flex-wrap justify-center gap-1.5">{c.sources.map((s) => <Pill key={s} tone="violet">{SOURCE_LABEL[s] ?? s}</Pill>)}{c.orders.length > 1 && <Pill tone="green">Repeat buyer</Pill>}</div>
      </div>
      <div className="grid grid-cols-3 gap-2 text-center">
        <Card className="px-2 py-3"><p className="text-lg font-bold">{money(c.spent)}</p><p className="text-[11px] text-muted-foreground">Spent</p></Card>
        <Card className="px-2 py-3"><p className="text-lg font-bold">{c.orders.length}</p><p className="text-[11px] text-muted-foreground">Orders</p></Card>
        <Card className="px-2 py-3"><p className="text-lg font-bold">{money(c.spent / Math.max(1, c.orders.filter((o) => o.paid).length))}</p><p className="text-[11px] text-muted-foreground">Avg order</p></Card>
      </div>
      <div className="grid grid-cols-3 gap-2">
        {wa ? <a href={`https://wa.me/${wa}`} target="_blank" rel="noreferrer" className="flex h-12 flex-col items-center justify-center rounded-2xl bg-[#25d366] text-[11px] font-semibold text-white"><MessageCircle className="size-4" />WhatsApp</a> : <span />}
        {c.phone ? <a href={`tel:${c.phone}`} className="flex h-12 flex-col items-center justify-center rounded-2xl border bg-card text-[11px] font-semibold"><Phone className="size-4" />Call</a> : <span />}
        {c.email ? <a href={`mailto:${c.email}`} className="flex h-12 flex-col items-center justify-center rounded-2xl border bg-card text-[11px] font-semibold"><Mail className="size-4" />Email</a> : <span />}
      </div>
      <div>
        <p className="px-1 pb-2 text-[15px] font-bold">Orders</p>
        <Card className="divide-y divide-border/60 overflow-hidden">
          {c.orders.map((o) => (
            <Link key={o.key} href={`/app/orders/${o.key}`} className="flex items-center gap-3 px-4 py-3 active:bg-muted/60">
              <div className="min-w-0 flex-1"><p className="text-[14px] font-semibold">{o.number}</p><p className="truncate text-xs text-muted-foreground">{SOURCE_LABEL[o.source] ?? o.source} · {ago(o.when)} · {o.items}</p></div>
              <div className="text-right"><p className="text-[14px] font-bold">{money(o.total, o.currency)}</p>{o.open ? <Pill tone="amber">Unfulfilled</Pill> : o.paid ? <Pill tone="green">Paid</Pill> : <Pill tone="gray">{o.payment}</Pill>}</div>
            </Link>
          ))}
        </Card>
      </div>
      {(c.email || c.phone) && <p className="px-1 text-xs text-muted-foreground">{c.email}{c.email && c.phone ? " · " : ""}{c.phone}</p>}
    </div>
  )
}
