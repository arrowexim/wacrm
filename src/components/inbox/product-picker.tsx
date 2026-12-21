"use client";

// Send products from the WhatsApp catalog in a chat: one product card,
// a list of up to 30 products, or the whole catalog. Buyers add them to
// a cart in WhatsApp and send it back as an order.

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { Check, Loader2, Search, ShoppingBag, Store } from "lucide-react";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { SHOP_LIMITS, type ShopMessagePayload } from "@/lib/whatsapp/interactive";

interface Option { id: string; name: string; price: number | null; currency: string }
interface Prod { id: string; name: string; image: string | null; category: string | null; options: Option[] }
interface Shop { whatsapp?: boolean; needs121?: boolean; catalogId?: string | null; products?: Prod[]; syncedAt?: string | null }

const priceText = (o: Option) => (o.price !== null ? `${o.currency} ${Number(o.price).toFixed(2)}` : null);

export function ProductPicker({ open, onOpenChange, onSend }: { open: boolean; onOpenChange: (v: boolean) => void; onSend: (p: ShopMessagePayload) => void }) {
  const [shop, setShop] = useState<Shop | null>(null);
  const [q, setQ] = useState("");
  const [picked, setPicked] = useState<string[]>([]);
  const [mode, setMode] = useState<"pick" | "catalog">("pick");
  const [body, setBody] = useState("Here are some products for you. Tap to see details and add to your cart 👇");
  const [header, setHeader] = useState("Our products");

  useEffect(() => {
    if (!open || shop) return;
    fetch("/api/whatsapp/shop").then((r) => r.json()).then(setShop).catch(() => setShop({}));
  }, [open, shop]);

  const rows = useMemo(() => {
    const all = (shop?.products ?? []).flatMap((p) => p.options.map((o) => ({ p, o, key: o.id, label: o.name !== "Default" ? `${p.name} · ${o.name}` : p.name })));
    const w = q.trim().toLowerCase();
    return w ? all.filter((r) => `${r.label} ${r.p.category ?? ""}`.toLowerCase().includes(w)) : all;
  }, [shop, q]);
  const byId = useMemo(() => new Map(rows.map((r) => [r.key, r])), [rows]);
  const allById = useMemo(() => new Map((shop?.products ?? []).flatMap((p) => p.options.map((o) => [o.id, { p, o, label: o.name !== "Default" ? `${p.name} · ${o.name}` : p.name }] as const))), [shop]);

  function toggle(id: string) {
    setPicked((x) => (x.includes(id) ? x.filter((y) => y !== id) : x.length >= SHOP_LIMITS.maxProducts ? x : [...x, id]));
  }

  function send() {
    const catalogId = shop?.catalogId;
    if (!catalogId) return;
    const preview = picked.map((id) => allById.get(id)).filter(Boolean).map((r) => ({ name: r!.label, image: r!.p.image, price: priceText(r!.o) }));
    let payload: ShopMessagePayload;
    if (mode === "catalog") {
      const first = shop?.products?.[0]?.options[0]?.id;
      payload = { kind: "catalog", body: body.trim() || "Browse our catalog 👇", ...(first ? { thumbnail_retailer_id: first } : {}), preview: [] };
    } else if (picked.length === 1) {
      payload = { kind: "product", body: body.trim() || "Tap to see details", catalog_id: catalogId, retailer_id: picked[0], preview };
    } else {
      // Group by category, at most 10 sections with titles of up to 24 characters.
      const groups = new Map<string, string[]>();
      for (const id of picked) {
        const cat = (allById.get(id)?.p.category || "Products").slice(0, SHOP_LIMITS.sectionTitleMax);
        groups.set(cat, [...(groups.get(cat) ?? []), id]);
      }
      let sections = [...groups.entries()].map(([title, retailer_ids]) => ({ title, retailer_ids }));
      if (sections.length > SHOP_LIMITS.maxSections) sections = [{ title: "Products", retailer_ids: picked }];
      payload = { kind: "product_list", header: header.trim().slice(0, 60) || "Our products", body: body.trim() || "Tap to see details", catalog_id: catalogId, sections, preview };
    }
    onSend(payload);
    setPicked([]);
    onOpenChange(false);
  }

  const noCatalog = shop && (!shop.whatsapp || !shop.catalogId || shop.needs121);
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[90vh] max-w-2xl overflow-hidden p-0">
        <DialogHeader className="border-b p-4">
          <DialogTitle className="flex items-center gap-2"><ShoppingBag className="h-5 w-5 text-primary" />Send products</DialogTitle>
          <DialogDescription>Buyers see product cards in WhatsApp, add them to a cart and send it back. The cart shows up in Orders.</DialogDescription>
        </DialogHeader>
        {!shop ? (
          <div className="flex items-center justify-center p-10"><Loader2 className="h-5 w-5 animate-spin" /></div>
        ) : noCatalog ? (
          <div className="flex flex-col items-start gap-3 p-6 text-sm">
            <p className="m-0 font-semibold">{shop.needs121 ? "The WhatsApp shop needs one database update." : "Link your WhatsApp catalog first."}</p>
            <p className="m-0 text-muted-foreground">{shop.needs121 ? "Ask your admin to run migration 121." : "It takes 2 minutes: link a Meta catalog, copy your products into it, and you can send them in any chat."}</p>
            <Link href="/settings?tab=whatsapp#shop" className="inline-flex h-10 items-center rounded-xl bg-gradient-to-r from-indigo-600 to-violet-600 px-4 font-semibold text-white">Set up WhatsApp shop</Link>
          </div>
        ) : (
          <div className="flex max-h-[70vh] flex-col">
            <div className="flex gap-2 border-b p-3">
              {(["pick", "catalog"] as const).map((m) => (
                <button key={m} type="button" onClick={() => setMode(m)} aria-pressed={mode === m}
                  className={cn("flex flex-1 items-center justify-center gap-2 rounded-xl border px-3 py-2 text-sm font-medium", mode === m ? "border-primary bg-primary/10 text-primary" : "hover:bg-muted")}>
                  {m === "pick" ? <ShoppingBag className="h-4 w-4" /> : <Store className="h-4 w-4" />}{m === "pick" ? "Pick products" : "Whole catalog"}
                </button>
              ))}
            </div>
            {mode === "pick" && (
              <>
                <label className="mx-3 mt-3 flex items-center gap-2 rounded-xl border px-3">
                  <Search className="h-4 w-4 text-muted-foreground" />
                  <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search products" className="h-10 min-w-0 flex-1 bg-transparent text-sm outline-none" />
                </label>
                <div className="m-3 min-h-0 flex-1 overflow-y-auto rounded-xl border">
                  {rows.length === 0 ? (
                    <p className="p-6 text-center text-sm text-muted-foreground">{shop.products?.length ? "No products match." : "No products in the catalog yet. Copy them in from Settings → WhatsApp → WhatsApp shop."}</p>
                  ) : (
                    rows.map((r) => {
                      const on = picked.includes(r.key);
                      return (
                        <button key={r.key} type="button" onClick={() => toggle(r.key)} aria-pressed={on} className={cn("flex w-full items-center gap-3 border-b px-3 py-2 text-left last:border-0 hover:bg-muted/50", on && "bg-primary/5")}>
                          <span className={cn("grid h-5 w-5 flex-none place-items-center rounded border", on ? "border-primary bg-primary text-white" : "border-muted-foreground/40")}>{on && <Check className="h-3.5 w-3.5" />}</span>
                          {r.p.image ? (
                            // eslint-disable-next-line @next/next/no-img-element -- product photo
                            <img src={r.p.image} alt="" className="h-10 w-10 flex-none rounded object-cover" />
                          ) : <span className="h-10 w-10 flex-none rounded bg-muted" />}
                          <span className="min-w-0 flex-1"><span className="block truncate text-sm font-medium">{r.label}</span><span className="block text-xs text-muted-foreground">{[r.p.category, priceText(r.o)].filter(Boolean).join(" · ")}</span></span>
                        </button>
                      );
                    })
                  )}
                </div>
                <p className="m-0 px-3 text-xs text-muted-foreground">{picked.length} picked · up to {SHOP_LIMITS.maxProducts}. One product sends a product card; more send a list.</p>
              </>
            )}
            <div className="flex flex-col gap-2 border-t p-3">
              {mode === "pick" && picked.length > 1 && (
                <label className="flex flex-col gap-1 text-xs font-medium">List title<input value={header} onChange={(e) => setHeader(e.target.value)} maxLength={60} className="h-10 rounded-xl border bg-background px-3 text-sm" /></label>
              )}
              <label className="flex flex-col gap-1 text-xs font-medium">Message
                <textarea value={body} onChange={(e) => setBody(e.target.value)} rows={2} maxLength={1024} className="rounded-xl border bg-background p-2 text-sm" />
              </label>
              <div className="flex justify-end gap-2">
                <Button variant="outline" onClick={() => onOpenChange(false)}>Cancel</Button>
                <Button onClick={send} disabled={mode === "pick" && picked.length === 0}>
                  {mode === "catalog" ? "Send catalog" : picked.length > 1 ? `Send ${picked.length} products` : "Send product"}
                </Button>
              </div>
            </div>
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}
