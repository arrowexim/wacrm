import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("NotFoundPage");
  return { title: { absolute: t("title") } };
}

// Shown for any unknown address, including shop, quote and invoice links
// that customers' own buyers open, so it carries no OrchidBird branding.
// "/" is the shop's own home page on a shop's domain.
export default async function NotFound() {
  const t = await getTranslations("NotFoundPage");
  return (
    <main className="flex min-h-dvh flex-col items-center justify-center gap-3 bg-background px-6 text-center text-foreground">
      <p className="text-sm font-semibold text-muted-foreground">404</p>
      <h1 className="text-2xl font-semibold">{t("title")}</h1>
      <p className="max-w-sm text-sm text-muted-foreground">{t("description")}</p>
      {/* A full page load: on a shop's own domain "/" is served by a rewrite. */}
      {/* eslint-disable-next-line @next/next/no-html-link-for-pages */}
      <a href="/" className="mt-2 inline-flex min-h-11 items-center rounded-lg bg-primary px-5 text-sm font-semibold text-primary-foreground">{t("home")}</a>
    </main>
  );
}
