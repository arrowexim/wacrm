"use client";

// "Install the app" for the store, shown only where the browser can
// install it (Chrome, Edge, Samsung) or on iPhone with a short how-to.

import { useEffect, useState } from "react";
import { useStoreI18n } from "./i18n";

type PromptEvent = Event & { prompt: () => Promise<void>; userChoice: Promise<{ outcome: string }> };

export function InstallApp() {
  const { t } = useStoreI18n();
  const [evt, setEvt] = useState<PromptEvent | null>(null);
  const [ios, setIos] = useState(false);
  const [help, setHelp] = useState(false);
  useEffect(() => {
    const standalone = window.matchMedia?.("(display-mode: standalone)").matches || (navigator as { standalone?: boolean }).standalone;
    if (standalone) return;
    // eslint-disable-next-line react-hooks/set-state-in-effect -- read the device once, after hydration
    setIos(/iphone|ipad|ipod/i.test(navigator.userAgent) && !/crios|fxios/i.test(navigator.userAgent));
    const on = (e: Event) => {
      e.preventDefault();
      setEvt(e as PromptEvent);
    };
    window.addEventListener("beforeinstallprompt", on);
    return () => window.removeEventListener("beforeinstallprompt", on);
  }, []);
  if (!evt && !ios) return null;
  return (
    <div className="flex flex-col items-center gap-2 py-6 text-sm">
      <button
        type="button"
        onClick={async () => {
          if (evt) {
            await evt.prompt();
            setEvt(null);
          } else setHelp((h) => !h);
        }}
        className="inline-flex min-h-11 items-center gap-2 px-4 font-semibold"
        style={{ border: "1px solid var(--border)", color: "var(--text)", borderRadius: "var(--btn-radius)" }}
      >
        <svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><rect x="7" y="2" width="10" height="20" rx="2" /><path d="M12 18h.01" /></svg>
        {t("Get our app")}
      </button>
      {help && <p className="m-0 max-w-xs text-center opacity-80">{t("On iPhone: tap Share, then Add to Home Screen.")}</p>}
    </div>
  );
}
