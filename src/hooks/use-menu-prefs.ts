"use client";

import { useCallback, useEffect, useState } from "react";
import { createClient } from "@/lib/supabase/client";
import { useAuth } from "@/hooks/use-auth";
import { cleanMenuPrefs, type MenuPrefs } from "@/lib/navigation/modules";

// The business's menu choices (Settings → Menu). Read once per account
// and shared by the sidebar, the phone app and the settings card; a save
// tells every open menu to update at once. Errors fall back to defaults.
const EVENT = "sellora:menu-prefs";
const cache = new Map<string, MenuPrefs>();

export function useMenuPrefs(): { prefs: MenuPrefs; loaded: boolean; save: (p: MenuPrefs) => Promise<void> } {
  const { accountId } = useAuth();
  const [prefs, setPrefs] = useState<MenuPrefs>(() => (accountId && cache.get(accountId)) || {});
  const [loaded, setLoaded] = useState(() => !!(accountId && cache.has(accountId)));

  useEffect(() => {
    if (!accountId) return;
    let live = true;
    const apply = (p: MenuPrefs) => {
      cache.set(accountId, p);
      if (live) {
        setPrefs(p);
        setLoaded(true);
      }
    };
    if (!cache.has(accountId)) {
      const db = createClient();
      void db
        .from("accounts")
        .select("menu_prefs, hair_catalog")
        .eq("id", accountId)
        .maybeSingle()
        .then(async ({ data, error }) => {
          // Before migration 119 there is no hair_catalog column: read the menu alone.
          if (error) {
            const r = await db.from("accounts").select("menu_prefs").eq("id", accountId).maybeSingle();
            return apply({ ...cleanMenuPrefs(r.data?.menu_prefs), hair: true });
          }
          apply({ ...cleanMenuPrefs(data?.menu_prefs), hair: Boolean(data?.hair_catalog) });
        }, () => apply({}));
    }
    const onChange = (e: Event) => apply({ ...(e as CustomEvent<MenuPrefs>).detail, hair: cache.get(accountId)?.hair });
    window.addEventListener(EVENT, onChange);
    return () => {
      live = false;
      window.removeEventListener(EVENT, onChange);
    };
  }, [accountId]);

  const save = useCallback(async (p: MenuPrefs) => {
    const res = await fetch("/api/account/menu", {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(p),
    });
    const j = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(j.error ?? "Not saved");
    window.dispatchEvent(new CustomEvent(EVENT, { detail: cleanMenuPrefs(j.menu_prefs ?? p) }));
  }, []);

  return { prefs, loaded, save };
}
