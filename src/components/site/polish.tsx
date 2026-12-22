"use client";

// Premium touches for the storefront: the small details that make a store feel
// expensive. Each one is light, works without the others, and stays still for
// shoppers who ask their device for reduced motion.
//  1 button squeeze     2 loading shimmer     3 basket fly       4 sticky buy bar
//  5 instant form tick  6 sliding underlines  7 count-up numbers 8 scroll reveal (site-anim)
//  9 send to sent       10 filling heart
import { useEffect, useRef, useState, type ReactNode } from "react";

export const POLISH_CSS = `
.ob-polish :is(button, a.inline-flex, a.flex, summary){transition:transform .14s cubic-bezier(.2,.8,.2,1), filter .14s}
.ob-polish :is(button, a.inline-flex, a.flex):active:not(:disabled){transform:scale(.96);filter:brightness(.96)}
@keyframes ob-shimmer{from{background-position:150% 0}to{background-position:-50% 0}}
.ob-polish .ob-img:not(.ob-loaded){background-image:linear-gradient(100deg,transparent 30%,color-mix(in srgb,var(--text) 9%,transparent) 50%,transparent 70%)!important;background-size:200% 100%!important;animation:ob-shimmer 1.3s linear infinite}
.ob-polish .ob-img img{transition:opacity .35s ease}
.ob-polish .ob-img:not(.ob-loaded) img{opacity:0}
.ob-polish .ob-nav a{position:relative;text-decoration:none!important}
.ob-polish .ob-nav a::after{content:"";position:absolute;left:0;right:0;bottom:-4px;height:1.5px;background:currentColor;transform:scaleX(0);transform-origin:right;transition:transform .3s cubic-bezier(.2,.8,.2,1)}
.ob-polish .ob-nav a:hover::after,.ob-polish .ob-nav a:focus-visible::after{transform:scaleX(1);transform-origin:left}
@keyframes ob-tick{to{stroke-dashoffset:0}}
@keyframes ob-pop{0%{transform:scale(.6);opacity:0}60%{transform:scale(1.08);opacity:1}100%{transform:scale(1)}}
.ob-tick{animation:ob-pop .35s cubic-bezier(.2,.8,.2,1) both}
.ob-tick path{stroke-dasharray:24;stroke-dashoffset:24;animation:ob-tick .4s .15s ease-out forwards}
@keyframes ob-plane{0%{transform:none;opacity:1}60%{transform:translate(18px,-14px) rotate(-12deg);opacity:0}61%{transform:translate(-14px,10px);opacity:0}100%{transform:none;opacity:1}}
.ob-sending .ob-plane{animation:ob-plane .7s ease-in-out infinite}
@keyframes ob-bar-in{from{transform:translateY(110%)}to{transform:none}}
.ob-buybar{animation:ob-bar-in .3s cubic-bezier(.2,.8,.2,1) both}
@media (prefers-reduced-motion: reduce){
.ob-polish *{animation:none!important;transition:none!important}
.ob-polish .ob-img img{opacity:1!important}
.ob-tick path{stroke-dashoffset:0}
}
`;

const reduced = () => typeof window !== "undefined" && !!window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;

/** Shimmer until each photo loads; numbers count up when they come into view; photos fly to the basket. */
export function usePolish(on: boolean) {
  useEffect(() => {
    if (!on || typeof window === "undefined") return;
    const root = document.querySelector(".ob-polish");
    if (!root) return;

    // 2. shimmer: mark photo frames loaded
    const mark = (frame: Element) => {
      const img = frame.querySelector("img");
      if (!img || (img.complete && img.naturalWidth > 0)) frame.classList.add("ob-loaded");
      else {
        const done = () => frame.classList.add("ob-loaded");
        img.addEventListener("load", done, { once: true });
        img.addEventListener("error", done, { once: true });
      }
    };
    const frames = () => root.querySelectorAll(".ob-img:not(.ob-loaded)").forEach(mark);
    frames();
    const mo = new MutationObserver(frames);
    mo.observe(root, { childList: true, subtree: true });

    // 7. count-up numbers
    let io: IntersectionObserver | null = null;
    if ("IntersectionObserver" in window && !reduced()) {
      io = new IntersectionObserver((entries) => {
        for (const e of entries) {
          if (!e.isIntersecting) continue;
          io?.unobserve(e.target);
          countUp(e.target as HTMLElement);
        }
      }, { threshold: 0.6 });
      root.querySelectorAll<HTMLElement>("[data-countup]").forEach((el) => {
        if (parseCount(el.textContent ?? "")) io?.observe(el);
      });
    }

    // 3. basket fly
    const onClick = (ev: Event) => {
      const btn = (ev.target as HTMLElement | null)?.closest?.("[data-ob-add]");
      if (!btn || (btn as HTMLButtonElement).disabled || reduced()) return;
      const scope = btn.closest("[data-ob-product]");
      const img = scope?.querySelector<HTMLImageElement>(".ob-img img") ?? null;
      if (!img || !img.src) return;
      fly(img);
    };
    root.addEventListener("click", onClick);
    return () => {
      mo.disconnect();
      io?.disconnect();
      root.removeEventListener("click", onClick);
    };
  }, [on]);
}

/** "1,250+", "30%", "$99", "2011": the number and what sits around it. */
export function parseCount(text: string): { pre: string; num: number; post: string; decimals: number; grouped: boolean } | null {
  const m = text.trim().match(/^([^\d-]{0,3})(\d{1,3}(?:,\d{3})+|\d+)(\.\d+)?(\D{0,6})$/);
  if (!m) return null;
  const grouped = m[2].includes(",");
  const num = Number(m[2].replace(/,/g, "") + (m[3] ?? ""));
  if (!Number.isFinite(num) || num <= 0) return null;
  return { pre: m[1], num, post: m[4], decimals: m[3] ? m[3].length - 1 : 0, grouped };
}

function countUp(el: HTMLElement) {
  const final = el.textContent ?? "";
  const c = parseCount(final);
  if (!c) return;
  // A year like 2011 counts from a little earlier, not from zero.
  const from = !c.pre && !c.post && c.num >= 1900 && c.num <= 2100 ? c.num - 30 : 0;
  const start = performance.now();
  const ms = 1100;
  const fmt = (v: number) => {
    const s = c.decimals ? v.toFixed(c.decimals) : String(Math.round(v));
    return c.grouped ? Number(s).toLocaleString("en-US", { minimumFractionDigits: c.decimals, maximumFractionDigits: c.decimals }) : s;
  };
  const step = (now: number) => {
    const t = Math.min(1, (now - start) / ms);
    const eased = 1 - Math.pow(1 - t, 3);
    el.textContent = t >= 1 ? final : `${c.pre}${fmt(from + (c.num - from) * eased)}${c.post}`;
    if (t < 1) requestAnimationFrame(step);
  };
  requestAnimationFrame(step);
}

function fly(img: HTMLImageElement) {
  const r = img.getBoundingClientRect();
  if (!r.width) return;
  const ghost = img.cloneNode(true) as HTMLImageElement;
  const size = Math.min(r.width, r.height, 160);
  Object.assign(ghost.style, {
    position: "fixed", left: `${r.left + r.width / 2 - size / 2}px`, top: `${r.top + r.height / 2 - size / 2}px`,
    width: `${size}px`, height: `${size}px`, objectFit: "cover", borderRadius: "16px", zIndex: "9999", pointerEvents: "none",
    boxShadow: "0 12px 30px rgba(0,0,0,.25)", opacity: "1",
  });
  ghost.removeAttribute("srcset");
  ghost.alt = "";
  document.body.appendChild(ghost);
  // The basket bar sits at the bottom centre of the screen.
  const tx = window.innerWidth / 2 - (r.left + r.width / 2);
  const ty = window.innerHeight - 48 - (r.top + r.height / 2);
  const anim = ghost.animate(
    [
      { transform: "translate(0,0) scale(1)", opacity: 1 },
      { transform: `translate(${tx * 0.5}px, ${ty * 0.2 - 80}px) scale(.6)`, opacity: 1, offset: 0.5 },
      { transform: `translate(${tx}px, ${ty}px) scale(.15)`, opacity: 0.2 },
    ],
    { duration: 700, easing: "cubic-bezier(.5,0,.2,1)" },
  );
  anim.onfinish = () => ghost.remove();
  anim.oncancel = () => ghost.remove();
}

/** 5 + 9: a check mark that draws itself. */
export function Tick({ size = 22 }: { size?: number }) {
  return (
    <svg className="ob-tick inline-block align-middle" aria-hidden="true" width={size} height={size} viewBox="0 0 24 24">
      <circle cx="12" cy="12" r="11" fill="var(--btn)" />
      <path d="M7 12.5l3.2 3.2L17 9" fill="none" stroke="var(--btn-text)" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

/** 9: the send button's paper plane flies while sending. */
export function Plane() {
  return (
    <svg className="ob-plane inline-block" aria-hidden="true" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <path d="M22 2L11 13" /><path d="M22 2l-7 20-4-9-9-4 20-7z" />
    </svg>
  );
}

/** The save heart works on every theme, with or without the premium touches. */
export const HEART_CSS = `.ob-heart{transition:transform .2s cubic-bezier(.2,.8,.2,1)}
.ob-heart:active{transform:scale(.85)}
.ob-heart .ob-fill{transition:clip-path .45s cubic-bezier(.2,.8,.2,1);clip-path:inset(100% 0 0 0)}
.ob-heart[aria-pressed=true] .ob-fill{clip-path:inset(0 0 0 0)}
`;

const SAVED_KEY = "ob-saved";
const SAVED_EVENT = "ob-saved-change";
export function readSaved(): string[] {
  try {
    const v = JSON.parse(window.localStorage.getItem(SAVED_KEY) ?? "[]");
    return Array.isArray(v) ? v.filter((x) => typeof x === "string").slice(0, 200) : [];
  } catch {
    return [];
  }
}

/** The ids this shopper saved, kept up to date as hearts are tapped. Empty until the page has loaded. */
export function useSavedIds(): string[] | null {
  const [ids, setIds] = useState<string[] | null>(null);
  useEffect(() => {
    const read = () => setIds(readSaved());
    read();
    window.addEventListener(SAVED_EVENT, read);
    window.addEventListener("storage", read);
    return () => {
      window.removeEventListener(SAVED_EVENT, read);
      window.removeEventListener("storage", read);
    };
  }, []);
  return ids;
}

/** 10: a heart that fills like a glass. Remembered on this shopper's device only. */
export function SaveHeart({ id, label, className = "" }: { id: string; label: string; className?: string }) {
  const [saved, setSaved] = useState(false);
  useEffect(() => {
    setSaved(readSaved().includes(id));
  }, [id]);
  const toggle = () => {
    const list = readSaved();
    const next = list.includes(id) ? list.filter((x) => x !== id) : [...list, id];
    try {
      window.localStorage.setItem(SAVED_KEY, JSON.stringify(next));
    } catch {
      /* private mode: the heart still fills for this visit */
    }
    setSaved(next.includes(id));
    window.dispatchEvent(new Event(SAVED_EVENT));
  };
  return (
    <button
      type="button"
      onClick={(e) => { e.preventDefault(); e.stopPropagation(); toggle(); }}
      aria-pressed={saved}
      aria-label={saved ? `Remove ${label} from saved` : `Save ${label}`}
      className={`ob-heart inline-flex size-11 items-center justify-center rounded-full border-0 p-0 ${className}`}
      style={{ background: "color-mix(in srgb, var(--bg) 85%, transparent)", color: "var(--text)" }}
    >
      <span className="relative block size-5">
        <svg className="absolute inset-0" viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true"><path d="M12 21s-7.5-4.6-9.6-9.3C.9 8.2 3 4.5 6.6 4.5c2.1 0 3.6 1.2 4.4 2.6.8-1.4 2.3-2.6 4.4-2.6 3.6 0 5.7 3.7 4.2 7.2C19.5 16.4 12 21 12 21z" /></svg>
        <svg className="ob-fill absolute inset-0" viewBox="0 0 24 24" width="20" height="20" aria-hidden="true"><path d="M12 21s-7.5-4.6-9.6-9.3C.9 8.2 3 4.5 6.6 4.5c2.1 0 3.6 1.2 4.4 2.6.8-1.4 2.3-2.6 4.4-2.6 3.6 0 5.7 3.7 4.2 7.2C19.5 16.4 12 21 12 21z" fill="var(--btn)" stroke="currentColor" strokeWidth="2" /></svg>
      </span>
    </button>
  );
}

/** 4: once the main buy button scrolls away, a slim bar keeps it in reach. */
export function StickyBuyBar({ watch, raised, children }: { watch: React.RefObject<HTMLElement | null>; raised: boolean; children: ReactNode }) {
  const [show, setShow] = useState(false);
  const seen = useRef(false);
  useEffect(() => {
    const el = watch.current;
    if (!el || typeof window === "undefined" || !("IntersectionObserver" in window)) return;
    const io = new IntersectionObserver(([e]) => {
      if (e.isIntersecting) seen.current = true;
      // Only after the shopper has scrolled past it, not before they reach it.
      setShow(!e.isIntersecting && seen.current && e.boundingClientRect.top < 0);
    });
    io.observe(el);
    return () => io.disconnect();
  }, [watch]);
  if (!show) return null;
  return (
    <div className={`ob-buybar fixed inset-x-3 z-40 mx-auto flex max-w-xl items-center gap-3 rounded-2xl p-2 pl-4 shadow-2xl ${raised ? "bottom-28" : "bottom-3"}`} style={{ background: "var(--bg)", color: "var(--text)", border: "1px solid var(--border)" }}>
      {children}
    </div>
  );
}
