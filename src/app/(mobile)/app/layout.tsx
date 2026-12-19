import type { Metadata, Viewport } from "next";
import { MobileShell } from "@/components/mobile/mobile-shell";

// The phone app (Android wrapper opens /app). Own shell: bottom tabs,
// no sidebar. Same auth and data as the desktop CRM.
export const metadata: Metadata = {
  title: "OrchidBird",
  robots: { index: false, follow: false, nocache: true },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
  themeColor: "#f3f6fd",
};

export default function MobileLayout({ children }: { children: React.ReactNode }) {
  return <MobileShell>{children}</MobileShell>;
}
