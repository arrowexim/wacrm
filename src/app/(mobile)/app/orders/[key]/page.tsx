"use client";

import { use } from "react";
import { ShopOrder } from "@/components/mobile/shop/orders";

export default function MobileOrder({ params }: { params: Promise<{ key: string }> }) {
  const { key } = use(params);
  return <ShopOrder orderKey={key} />;
}
