"use client";

// Stores: one page per menu item.
import { Suspense } from "react";
import { notFound, useParams } from "next/navigation";
import { StorePage } from "@/components/store/store-shell";
import { StoreCollections, StoreInventory } from "@/components/store/store-products";
import { StoreAnalytics, StoreContentHub, StoreDiscounts, StoreSettings } from "@/components/store/store-more";
import { StoreCustomers } from "@/components/store/store-customers";
import { StoreCustomerAccounts, StoreShipping, StoreTaxes } from "@/components/store/store-settings-pages";
import { ThemesPage } from "@/components/site/themes-page";
import { StoreContentPanel, type ContentTab } from "@/components/site/store-content";
import { StoreDomains } from "@/components/site/store-domains";
import { StoreSeo } from "@/components/site/store-seo";
import { StorePayments } from "@/components/site/store-orders";
import { ChannelsManager } from "@/components/channels/channels-manager";
import { Catalogue, Photos, WebsiteChat } from "@/components/share/share-manager";

const CONTENT: Record<string, { tab: ContentTab; title: string; sub: string }> = {
  pages: { tab: "pages", title: "Pages", sub: "About, contact, policies and any other page on your store." },
  blog: { tab: "blog", title: "Blog posts", sub: "Articles that bring buyers in from search." },
  navigation: { tab: "navigation", title: "Menus", sub: "The menus in your store's header and footer." },
  preferences: { tab: "preferences", title: "Preferences", sub: "Store name, search engine listing, password and tracking." },
  embeds: { tab: "embeds", title: "App embeds", sub: "Add-ons that show on every page, like the WhatsApp chat button." },
  markets: { tab: "markets", title: "Markets", sub: "Sell in your buyers' language and show prices in their currency." },
};

function Section({ section }: { section: string }) {
  if (section === "inventory") return <StoreInventory />;
  if (section === "collections") return <StoreCollections />;
  if (section === "discounts") return <StoreDiscounts />;
  if (section === "content") return <StoreContentHub />;
  if (section === "analytics") return <StoreAnalytics />;
  if (section === "settings") return <StoreSettings />;
  if (section === "customers") return <StoreCustomers />;
  if (section === "shipping") return <StoreShipping />;
  if (section === "taxes") return <StoreTaxes />;
  if (section === "customer-accounts") return <StoreCustomerAccounts />;
  if (section === "themes") return <StorePage title="Themes" wide><ThemesPage /></StorePage>;
  if (CONTENT[section]) {
    const c = CONTENT[section];
    return <StorePage title={c.title} sub={c.sub} wide><StoreContentPanel key={c.tab} tab={c.tab} /></StorePage>;
  }
  if (section === "domains") return <div className="mx-auto w-full max-w-6xl p-4 md:p-8"><StoreDomains /></div>;
  if (section === "seo") return <div className="mx-auto w-full max-w-6xl p-4 md:p-8"><StoreSeo /></div>;
  if (section === "payments") return <div className="mx-auto max-w-5xl p-4 md:p-8"><StorePayments /></div>;
  if (section === "marketplaces") return <StorePage title="Marketplaces" sub="Wix, Shopify, WooCommerce, BigCommerce, Squarespace, TikTok Shop, Amazon, eBay, Etsy and Walmart: products, orders and stock in step."><ChannelsManager /></StorePage>;
  if (section === "catalogue") return <StorePage title="Catalogue link" sub="A price list buyers can open from WhatsApp."><Catalogue /></StorePage>;
  if (section === "chat") return <StorePage title="Website chat" sub="A WhatsApp button for any other website you have."><WebsiteChat /></StorePage>;
  if (section === "photos") return <StorePage title="Files" sub="Photos the WhatsApp bot sends buyers."><Photos /></StorePage>;
  notFound();
}

export default function StoreSectionPage() {
  const { section } = useParams<{ section: string }>();
  return (
    <Suspense>
      <Section section={section} />
    </Suspense>
  );
}
