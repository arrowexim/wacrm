"use client";
import { Suspense } from "react";
import { StoreOrdersHub } from "@/components/store/store-orders-hub";

export default function Page() {
  return <Suspense><StoreOrdersHub /></Suspense>;
}
