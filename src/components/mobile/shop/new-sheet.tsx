"use client";

// The floating + button: start anything in one tap.

import Link from "next/link";
import { useState } from "react";
import { FileText, Mail, Package, Plus, Receipt, UserPlus, X } from "lucide-react";

const ITEMS = [
  { href: "/store/products?new=1", label: "Product", icon: Package },
  { href: "/export", label: "WhatsApp quote", icon: FileText },
  { href: "/invoices?new=1", label: "Invoice", icon: Receipt },
  { href: "/contacts?new=1", label: "Contact", icon: UserPlus },
  { href: "/mail?compose=1", label: "Email", icon: Mail },
] as const;

export function NewButton() {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button type="button" aria-label="Create new" onClick={() => setOpen(true)} className="fixed bottom-[calc(76px+env(safe-area-inset-bottom))] right-4 z-40 grid size-14 place-items-center rounded-full bg-primary text-primary-foreground shadow-[0_14px_30px_-10px_var(--primary)] active:scale-95">
        <Plus className="size-6" />
      </button>
      {open && (
        <div className="fixed inset-0 z-50 flex items-end bg-black/50" onClick={() => setOpen(false)} role="dialog" aria-modal="true" aria-label="Create new">
          <div className="w-full rounded-t-[28px] bg-card p-5 pb-[max(1.25rem,env(safe-area-inset-bottom))]" onClick={(e) => e.stopPropagation()}>
            <div className="mb-4 flex items-center"><p className="flex-1 text-lg font-bold">Create</p><button type="button" aria-label="Close" onClick={() => setOpen(false)} className="grid size-9 place-items-center rounded-full bg-muted"><X className="size-4" /></button></div>
            <div className="grid grid-cols-3 gap-2">
              {ITEMS.map((i) => (
                <Link key={i.label} href={i.href} onClick={() => setOpen(false)} className="flex flex-col items-center gap-2 rounded-2xl border bg-background px-2 py-4 text-[12px] font-semibold active:bg-muted">
                  <span className="grid size-10 place-items-center rounded-2xl bg-primary/12 text-primary"><i.icon className="size-5" /></span>
                  {i.label}
                </Link>
              ))}
            </div>
          </div>
        </div>
      )}
    </>
  );
}
