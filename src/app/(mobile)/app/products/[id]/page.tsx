"use client";

import { use } from "react";
import { ShopProduct } from "@/components/mobile/shop/products";

export default function MobileProduct({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  return <ShopProduct id={id} />;
}
