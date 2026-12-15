"use client";

import { Suspense } from "react";
import { ShopProducts } from "@/components/mobile/shop/products";

export default function MobileProducts() {
  return <Suspense><ShopProducts /></Suspense>;
}
