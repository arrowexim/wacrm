// Catalogue & website moved into Stores. Old links land on the same section.
import { redirect } from "next/navigation";

const MAP: Record<string, string> = {
  website: "/store/themes",
  orders: "/store/orders?view=website",
  payments: "/store/payments",
  domains: "/store/domains",
  pages: "/store/pages",
  blog: "/store/blog",
  navigation: "/store/navigation",
  preferences: "/store/preferences",
  embeds: "/store/embeds",
  markets: "/store/markets",
  catalogue: "/store/catalogue",
  chat: "/store/chat",
  photos: "/store/photos",
};

export default async function SharePage({ searchParams }: { searchParams: Promise<{ tab?: string | string[] }> }) {
  const { tab } = await searchParams;
  redirect((typeof tab === "string" && MAP[tab]) || "/store");
}
