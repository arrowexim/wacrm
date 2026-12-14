"use client";
import { Suspense } from "react";
import { StoreProducts } from "@/components/store/store-products";

export default function Page() {
  return <Suspense><StoreProducts /></Suspense>;
}
