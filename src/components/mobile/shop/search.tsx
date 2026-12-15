"use client";

// Search everything on the phone: orders, products, customers and chats.

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { Loader2, Search } from "lucide-react";
import { unify, useStoreData } from "@/components/store/store-data";
import { createClient } from "@/lib/supabase/client";
import { Card, money } from "./ui";
import { groupCustomers } from "./customers";

interface Chat { id: string; contact: { name: string | null; phone: string } | null; last_message_text: string | null }

export function ShopSearch() {
  const [q, setQ] = useState("");
  const { web, market, channels, products } = useStoreData({ orders: true, products: true });
  const [chats, setChats] = useState<Chat[]>([]);
  const orders = useMemo(() => (web && market ? unify(web, market, channels) : []), [web, market, channels]);
  const s = q.trim().toLowerCase();
  useEffect(() => {
    if (s.length < 2) return;
    const t = setTimeout(async () => {
      const like = `%${s.replace(/[%,()]/g, " ")}%`;
      const { data } = await createClient().from("conversations").select("id, last_message_text, contact:contacts!inner(name, phone)").or(`name.ilike.${like},phone.ilike.${like}`, { referencedTable: "contacts" }).limit(8);
      setChats((data ?? []) as unknown as Chat[]);
    }, 300);
    return () => clearTimeout(t);
  }, [s]);
  const hit = (xs: (string | null | undefined)[]) => xs.some((x) => (x ?? "").toLowerCase().includes(s));
  const o = s.length < 2 ? [] : orders.filter((x) => hit([x.number, x.buyer, x.email, x.items])).slice(0, 8);
  const p = s.length < 2 ? [] : (products ?? []).filter((x) => hit([x.name, x.sku, ...x.variants.map((v) => v.sku)])).slice(0, 8);
  const c = s.length < 2 ? [] : groupCustomers(orders).filter((x) => hit([x.name, x.email, x.phone])).slice(0, 8);
  const loading = !web || !products;
  return (
    <div className="flex flex-col gap-4">
      <label className="flex h-12 items-center gap-2 rounded-2xl border border-primary/40 bg-card px-4 ring-4 ring-primary/10">
        <Search className="size-5 text-primary" />
        <input autoFocus value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search orders, products, customers, chats" className="min-w-0 flex-1 bg-transparent text-base outline-none" />
        {loading && <Loader2 className="size-4 animate-spin text-muted-foreground" />}
      </label>
      {s.length < 2 && <p className="px-1 text-sm text-muted-foreground">Type at least 2 letters: an order number, a buyer, a product, a SKU or a phone number.</p>}
      {s.length >= 2 && !o.length && !p.length && !c.length && !chats.length && !loading && <p className="px-1 text-sm text-muted-foreground">Nothing found for “{q}”.</p>}
      {o.length > 0 && <Group title="Orders">{o.map((x) => <Row key={x.key} href={`/app/orders/${x.key}`} title={`${x.number} · ${x.buyer}`} sub={x.items} right={money(x.total, x.currency)} />)}</Group>}
      {p.length > 0 && <Group title="Products">{p.map((x) => <Row key={x.id} href={`/app/products/${x.id}`} title={x.name} sub={`${x.variants.reduce((t, v) => t + Number(v.qty || 0), 0)} in stock`} right={x.price != null ? money(x.price, x.price_currency) : ""} />)}</Group>}
      {c.length > 0 && <Group title="Customers">{c.map((x) => <Row key={x.key} href={`/app/customers/${encodeURIComponent(x.key)}`} title={x.name} sub={`${x.orders.length} orders`} right={money(x.spent)} />)}</Group>}
      {chats.length > 0 && <Group title="Chats">{chats.map((x) => <Row key={x.id} href={`/inbox?c=${x.id}`} title={x.contact?.name || `+${x.contact?.phone ?? ""}`} sub={x.last_message_text ?? ""} />)}</Group>}
    </div>
  );
}

function Group({ title, children }: { title: string; children: React.ReactNode }) {
  return <div><p className="px-1 pb-2 text-[13px] font-bold uppercase tracking-wide text-muted-foreground">{title}</p><Card className="divide-y divide-border/60 overflow-hidden">{children}</Card></div>;
}
function Row({ href, title, sub, right }: { href: string; title: string; sub?: string; right?: string }) {
  return (
    <Link href={href} className="flex items-center gap-3 px-4 py-3 active:bg-muted/60">
      <div className="min-w-0 flex-1"><p className="truncate text-[14px] font-semibold">{title}</p>{sub && <p className="truncate text-xs text-muted-foreground">{sub}</p>}</div>
      {right && <span className="text-[13px] font-bold">{right}</span>}
    </Link>
  );
}
