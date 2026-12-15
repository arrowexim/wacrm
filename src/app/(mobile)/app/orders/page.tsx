"use client";

import { Suspense } from "react";
import { ShopOrders } from "@/components/mobile/shop/orders";

export default function MobileOrders() {
  return <Suspense><ShopOrders /></Suspense>;
}
