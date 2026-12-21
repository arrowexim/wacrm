"use client";

import { useState } from "react";
import { toast } from "sonner";
import { Switch } from "@/components/ui/switch";
import { useAuth } from "@/hooks/use-auth";
import { useMenuPrefs } from "@/hooks/use-menu-prefs";
import { GROUPS, MODULES, isShown, setShown, type MenuPrefs } from "@/lib/navigation/modules";
import { cn } from "@/lib/utils";

/** Settings → Menu: choose which sections show for the whole business. */
export function MenuSettings() {
  const { accountRole } = useAuth();
  const { prefs, loaded, save } = useMenuPrefs();
  const [busy, setBusy] = useState<string | null>(null);
  const isAdmin = accountRole === "owner" || accountRole === "admin";

  const toggle = async (id: string, on: boolean) => {
    const next: MenuPrefs = setShown(prefs, id, on);
    setBusy(id);
    try {
      await save(next);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(null);
    }
  };

  return (
    <div className="flex flex-col gap-4">
      <div>
        <h2 className="text-lg font-semibold">Menu</h2>
        <p className="text-sm text-muted-foreground">
          Choose the sections your business uses. Hidden sections leave the menu on the computer and in the phone app for
          everyone; nothing is deleted and you can turn them back on any time.
        </p>
      </div>
      {!isAdmin && <p className="text-sm text-muted-foreground">Only owners and admins can change the menu.</p>}
      {GROUPS.map((g) => (
        <div key={g.id} className="rounded-2xl border bg-card">
          <div className="border-b px-4 py-2.5">
            <div className="text-sm font-semibold">{g.title}</div>
            <div className="text-xs text-muted-foreground">{g.sub}</div>
          </div>
          {MODULES.filter((m) => m.group === g.id && (!m.hairOnly || prefs.hair)).map((m) => (
            <label key={m.id} className={cn("flex items-center gap-3 px-4 py-2.5", m.core && "opacity-70")}>
              <m.icon className="size-4 flex-none text-muted-foreground" aria-hidden="true" />
              <span className="min-w-0 flex-1">
                <span className="block text-sm font-medium">{m.label}</span>
                <span className="block truncate text-xs text-muted-foreground">{m.core ? "Always on" : m.hint}</span>
              </span>
              <Switch
                checked={isShown(m, prefs)}
                disabled={!loaded || !isAdmin || m.core || busy === m.id}
                onCheckedChange={(v: boolean) => void toggle(m.id, v)}
                aria-label={`Show ${m.label}`}
              />
            </label>
          ))}
        </div>
      ))}
    </div>
  );
}
