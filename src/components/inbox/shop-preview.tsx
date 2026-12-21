"use client";

// How a WhatsApp shop message looks in the inbox: the product cards the
// buyer sees, or the "View catalog" message.

import { ClipboardList, ShoppingBag, Store } from "lucide-react";
import type { RichMessagePayload, ShopMessagePayload } from "@/lib/whatsapp/interactive";

export function isShopPayload(p: { kind: string }): p is RichMessagePayload {
  return p.kind === "product" || p.kind === "product_list" || p.kind === "catalog" || p.kind === "form";
}

export function ShopPreview({ payload }: { payload: RichMessagePayload }) {
  if (payload.kind === "form") {
    return (
      <div className="flex min-w-[220px] max-w-[300px] flex-col gap-2">
        {payload.body && <p className="m-0 whitespace-pre-wrap text-sm">{payload.body}</p>}
        <div className="flex items-center justify-center gap-1.5 border-t pt-2 text-sm font-medium text-primary"><ClipboardList className="h-4 w-4" aria-hidden="true" />{payload.cta}</div>
        <span className="text-[10px] font-medium uppercase tracking-wide text-muted-foreground">Form{payload.title ? ` · ${payload.title}` : ""}</span>
      </div>
    );
  }
  return <ProductsPreview payload={payload} />;
}

function ProductsPreview({ payload }: { payload: ShopMessagePayload }) {
  const items = payload.preview ?? [];
  return (
    <div className="flex min-w-[220px] max-w-[300px] flex-col gap-2">
      {payload.kind === "product_list" && <div className="text-sm font-semibold">{payload.header}</div>}
      {payload.kind === "catalog" ? (
        <div className="flex items-center gap-2 rounded-lg border bg-background/60 p-2 text-sm">
          <Store className="h-5 w-5 text-primary" aria-hidden="true" />
          <span className="font-medium">View catalog</span>
        </div>
      ) : (
        <div className="flex flex-col gap-1.5">
          {items.slice(0, 6).map((it, i) => (
            <div key={i} className="flex items-center gap-2 rounded-lg border bg-background/60 p-1.5">
              {it.image ? (
                // eslint-disable-next-line @next/next/no-img-element -- product photo
                <img src={it.image} alt="" className="h-10 w-10 flex-none rounded object-cover" />
              ) : (
                <span className="grid h-10 w-10 flex-none place-items-center rounded bg-muted"><ShoppingBag className="h-4 w-4" aria-hidden="true" /></span>
              )}
              <span className="min-w-0 flex-1">
                <span className="block truncate text-xs font-medium">{it.name}</span>
                {it.price && <span className="block text-[11px] text-muted-foreground">{it.price}</span>}
              </span>
            </div>
          ))}
          {items.length > 6 && <span className="text-[11px] text-muted-foreground">+{items.length - 6} more products</span>}
        </div>
      )}
      {payload.body && <p className="m-0 whitespace-pre-wrap text-sm">{payload.body}</p>}
      {payload.footer && <p className="m-0 text-[11px] text-muted-foreground">{payload.footer}</p>}
      <span className="inline-flex items-center gap-1 text-[10px] font-medium uppercase tracking-wide text-muted-foreground">
        <ShoppingBag className="h-3 w-3" aria-hidden="true" /> {payload.kind === "catalog" ? "Catalog" : payload.kind === "product" ? "Product" : "Products"} · buyers can add to cart
      </span>
    </div>
  );
}
