"use client";

// "Search everything": one box that jumps to any app or settings page.
// Opens with Ctrl+K / ⌘K anywhere in the CRM, or from the search buttons
// in the sidebar and header (they dispatch the open event below).

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { ArrowRight, CircleHelp, Search, Settings } from "lucide-react";
import { GUIDES } from "@/lib/help/guides";
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog";
import { useMenuPrefs } from "@/hooks/use-menu-prefs";
import { GROUPS, visibleModules, type Module } from "@/lib/navigation/modules";
import { SECTION_META, SETTINGS_SECTIONS } from "@/components/settings/settings-sections";

export const OPEN_PALETTE_EVENT = "orchidbird:open-search";

export function openCommandPalette() {
  window.dispatchEvent(new Event(OPEN_PALETTE_EVENT));
}

interface Item {
  id: string;
  label: string;
  hint: string;
  href: string;
  group: string;
  icon: Module["icon"];
  color: string;
}

/** The key hint for this computer: ⌘K on a Mac, Ctrl K elsewhere. */
export function useShortcutLabel() {
  const [label, setLabel] = useState("Ctrl K");
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    if (/Mac|iPhone|iPad/.test(navigator.platform)) setLabel("⌘K");
  }, []);
  return label;
}

export function CommandPalette() {
  const router = useRouter();
  const { prefs } = useMenuPrefs();
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState("");
  const [active, setActive] = useState(0);
  const listRef = useRef<HTMLUListElement>(null);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setOpen((v) => !v);
      }
    };
    const onOpen = () => setOpen(true);
    window.addEventListener("keydown", onKey);
    window.addEventListener(OPEN_PALETTE_EVENT, onOpen);
    return () => {
      window.removeEventListener("keydown", onKey);
      window.removeEventListener(OPEN_PALETTE_EVENT, onOpen);
    };
  }, []);

  const items = useMemo<Item[]>(() => {
    const title = new Map(GROUPS.map((g) => [g.id, g.title]));
    const apps: Item[] = visibleModules(prefs).map((m) => ({
      id: m.id, label: m.label, hint: m.hint, href: m.href, group: title.get(m.group) ?? "Apps", icon: m.icon, color: m.color,
    }));
    const settings: Item[] = SETTINGS_SECTIONS.map((s) => ({
      id: `settings-${s}`,
      label: s === "overview" ? "Settings" : SECTION_META[s].label,
      hint: s === "overview" ? "Everything you can set up" : "Settings",
      href: `/settings?tab=${s}`,
      group: "Settings",
      icon: s === "overview" ? Settings : SECTION_META[s].icon,
      color: "#475569",
    }));
    const help: Item[] = [
      { id: "help", label: "Help Center", hint: "Guides for every page, and the tour", href: "/help", group: "Help", icon: CircleHelp, color: "#4f46e5" },
      ...GUIDES.map((g) => ({ id: `help-${g.id}`, label: `How ${g.title} works`, hint: g.purpose, href: `/help#${g.id}`, group: "Help", icon: CircleHelp, color: "#4f46e5" })),
    ];
    return [...apps, ...settings, ...help];
  }, [prefs]);

  const shown = useMemo(() => {
    const words = q.trim().toLowerCase().split(/\s+/).filter(Boolean);
    // Page guides show only when searching, so the empty list stays short.
    if (!words.length) return items.filter((i) => !i.id.startsWith("help-"));
    return items
      .map((it) => {
        const label = it.label.toLowerCase();
        const text = `${label} ${it.hint.toLowerCase()} ${it.group.toLowerCase()}`;
        if (!words.every((w) => text.includes(w))) return null;
        return { it, score: label.startsWith(words[0]) ? 0 : label.includes(words[0]) ? 1 : 2 };
      })
      .filter((x): x is { it: Item; score: number } => !!x)
      .sort((a, b) => a.score - b.score)
      .map((x) => x.it);
  }, [items, q]);

  const go = useCallback((it: Item | undefined) => {
    if (!it) return;
    setOpen(false);
    setQ("");
    router.push(it.href);
  }, [router]);

  useEffect(() => {
    listRef.current?.querySelector(`[data-i="${active}"]`)?.scrollIntoView({ block: "nearest" });
  }, [active]);

  return (
    <Dialog open={open} onOpenChange={(v: boolean) => { setOpen(v); if (!v) setQ(""); }}>
      <DialogContent className="top-[12vh] translate-y-0 gap-0 overflow-hidden p-0 sm:max-w-xl" showCloseButton={false}>
        <DialogTitle className="sr-only">Search apps and settings</DialogTitle>
        <div className="flex items-center gap-3 border-b px-4">
          <Search className="size-5 shrink-0 text-muted-foreground" />
          <input
            autoFocus
            value={q}
            onChange={(e) => { setQ(e.target.value); setActive(0); }}
            onKeyDown={(e) => {
              if (e.key === "ArrowDown") { e.preventDefault(); setActive((a) => Math.min(a + 1, shown.length - 1)); }
              else if (e.key === "ArrowUp") { e.preventDefault(); setActive((a) => Math.max(a - 1, 0)); }
              else if (e.key === "Enter") { e.preventDefault(); go(shown[active]); }
            }}
            placeholder="Search apps and settings…"
            aria-label="Search apps and settings"
            className="h-14 flex-1 bg-transparent text-base outline-none placeholder:text-muted-foreground"
          />
          <kbd className="hidden rounded-md border bg-muted px-1.5 py-0.5 text-[11px] text-muted-foreground sm:block">Esc</kbd>
        </div>
        <ul ref={listRef} className="max-h-[60vh] overflow-y-auto p-2" role="listbox" aria-label="Results">
          {shown.length === 0 && <li className="px-3 py-8 text-center text-sm text-muted-foreground">Nothing matches “{q}”.</li>}
          {shown.map((it, i) => {
            const head = i === 0 || shown[i - 1].group !== it.group;
            return (
              <li key={it.id}>
                {head && <p className="px-3 pb-1 pt-3 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">{it.group}</p>}
                <button
                  type="button"
                  data-i={i}
                  role="option"
                  aria-selected={i === active}
                  onMouseEnter={() => setActive(i)}
                  onClick={() => go(it)}
                  className={`flex w-full items-center gap-3 rounded-xl px-3 py-2 text-left ${i === active ? "bg-accent text-accent-foreground" : ""}`}
                >
                  <span className="grid size-9 shrink-0 place-items-center rounded-lg" style={{ background: `${it.color}17`, color: it.color }}>
                    <it.icon className="size-[18px]" />
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-sm font-medium">{it.label}</span>
                    <span className="block truncate text-xs text-muted-foreground">{it.hint}</span>
                  </span>
                  {i === active && <ArrowRight className="size-4 shrink-0 text-muted-foreground" />}
                </button>
              </li>
            );
          })}
        </ul>
      </DialogContent>
    </Dialog>
  );
}
