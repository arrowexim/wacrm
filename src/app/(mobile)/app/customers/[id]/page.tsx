"use client";

import { use } from "react";
import { ShopCustomer } from "@/components/mobile/shop/customers";

export default function MobileCustomer({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  return <ShopCustomer id={id} />;
}
