import type { Metadata } from "next";
import type { ReactNode } from "react";
import Image from "next/image";

// Shared metadata for auth pages (login / signup / forgot-password).
// None of these should be indexed — they'd compete with the marketing
// landing in SERPs and offer nothing to a searcher who hasn't already
// signed up. Each page still gets its own <title> via its own
// metadata.title override below the route group layout.
export const metadata: Metadata = {
  robots: {
    index: false,
    follow: false,
    nocache: true,
    googleBot: {
      index: false,
      follow: false,
      noimageindex: true,
    },
  },
};

export default function AuthLayout({ children }: { children: ReactNode }) {
  return (
    <>
      <div className="lg:grid lg:min-h-screen lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
        {/* Brand showcase: desktop only, so phones still get the form first. */}
        <aside className="relative hidden overflow-hidden bg-[#fcfcff] lg:block">
          <Image
            src="/brand/orchidbird-showcase.jpg"
            alt="OrchidBird: your business in your pocket. 14 tools on web and mobile."
            fill
            priority
            sizes="50vw"
            className="object-cover object-left-top"
          />
        </aside>
        <div className="min-w-0">{children}</div>
      </div>
      <footer className="fixed inset-x-0 bottom-0 z-10 flex flex-wrap items-center justify-center gap-x-4 gap-y-1 bg-background/80 px-4 py-2 text-xs text-muted-foreground backdrop-blur">
        <a href="/privacy" className="underline hover:text-foreground">Privacy Policy</a>
        <a href="/terms" className="underline hover:text-foreground">Terms of Service</a>
        <span className="flex items-center gap-1">
          <svg viewBox="0 0 28 20" className="h-3 w-[18px]" aria-hidden="true"><rect width="28" height="20" rx="5" fill="#FF0000" /><path d="M11 5.5v9l8-4.5z" fill="#fff" /></svg>
          Uses YouTube API Services ·{" "}
          <a href="https://www.youtube.com/t/terms" className="underline hover:text-foreground">YouTube Terms</a> ·{" "}
          <a href="http://www.google.com/policies/privacy" className="underline hover:text-foreground">Google Privacy Policy</a>
        </span>
      </footer>
    </>
  );
}
