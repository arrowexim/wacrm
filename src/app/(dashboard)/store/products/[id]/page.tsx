"use client";
import { useParams } from "next/navigation";
import { StoreProductPage } from "@/components/store/store-products";

export default function Page() {
  const { id } = useParams<{ id: string }>();
  return <StoreProductPage id={id} />;
}
