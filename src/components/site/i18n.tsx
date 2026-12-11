"use client";

// Language and currency for the public storefront. The page is already
// rendered in the buyer's language (?lang=); this context gives the
// fixed words (t) and shows dollar prices in the buyer's chosen currency.

import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import { formatMoney, translator, type Tr } from "@/lib/site/markets";

interface StoreI18n {
  lang: string;
  t: Tr;
  money: (usd: number) => string;
  currency: string;
  currencies: { code: string; rate: number }[];
  setCurrency: (code: string) => void;
}

const fallback: StoreI18n = { lang: "en", t: (s) => s, money: (usd) => formatMoney(usd, null), currency: "USD", currencies: [], setCurrency: () => {} };
const Ctx = createContext<StoreI18n>(fallback);
export const useStoreI18n = () => useContext(Ctx);

const KEY = "orchidra-currency";

export function StoreI18nProvider({ children, lang, ui, currencies, storeKey }: { children: ReactNode; lang: string; ui: Record<string, string> | null; currencies: { code: string; rate: number }[]; storeKey: string }) {
  const [currency, setCur] = useState("USD");
  useEffect(() => {
    try {
      const saved = localStorage.getItem(`${KEY}:${storeKey}`);
      // eslint-disable-next-line react-hooks/set-state-in-effect -- read the buyer's saved choice once, after hydration
      if (saved && (saved === "USD" || currencies.some((c) => c.code === saved))) setCur(saved);
    } catch {
      /* storage blocked */
    }
  }, [currencies, storeKey]);
  const value = useMemo<StoreI18n>(() => {
    const cur = currencies.find((c) => c.code === currency) ?? null;
    const locale = lang === "en" ? "en-US" : lang;
    return {
      lang,
      t: translator(ui),
      money: (usd) => formatMoney(usd, cur, locale),
      currency: cur ? cur.code : "USD",
      currencies,
      setCurrency: (code) => {
        setCur(code);
        try {
          localStorage.setItem(`${KEY}:${storeKey}`, code);
        } catch {
          /* storage blocked */
        }
      },
    };
  }, [lang, ui, currencies, currency, storeKey]);
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}
