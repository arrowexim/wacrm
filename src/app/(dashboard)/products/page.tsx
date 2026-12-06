"use client";

import { ProductsManager } from "@/components/inventory/products-manager";

export default function ProductsPage() {
  return (
    <div className="mx-auto max-w-4xl space-y-4 p-4 md:p-6">
      <div>
        <h1 className="text-2xl font-semibold">Products & stock</h1>
        <p className="text-sm text-muted-foreground">
          Your products with their options (size, colour, length…), stock levels, cost and low-stock alerts.
        </p>
      </div>
      <ProductsManager />
    </div>
  );
}
