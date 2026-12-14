"use client";
import { useParams } from "next/navigation";
import { StoreOrderPage } from "@/components/store/store-orders-hub";

export default function Page() {
  const { id } = useParams<{ id: string }>();
  return <StoreOrderPage id={id} />;
}
