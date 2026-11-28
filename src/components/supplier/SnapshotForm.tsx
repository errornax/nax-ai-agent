"use client";

import { useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { Select } from "@/components/ui/Select";
import { useToast } from "@/components/ui/Toast";
import { useAdminFetch } from "@/components/providers/useAdminFetch";

const STOCK_OPTIONS = [
  { value: "in_stock", label: "In stock" },
  { value: "out_of_stock", label: "Out of stock" },
  { value: "unlimited", label: "Unlimited" },
  { value: "unknown", label: "Unknown" },
];

/**
 * Records an observation of a supplier product.
 *
 * This is the human-assisted half of the supplier integration: the operator
 * reads the storefront in a browser and enters what they saw. The system
 * stores the observation with its evidence and timestamp.
 */
export function SnapshotForm({ supplierId }: { supplierId: string }) {
  const router = useRouter();
  const { push } = useToast();
  const adminFetch = useAdminFetch();

  const [externalProductId, setExternalProductId] = useState("");
  const [productName, setProductName] = useState("");
  const [price, setPrice] = useState("");
  const [currency, setCurrency] = useState("SAR");
  const [stockStatus, setStockStatus] = useState("in_stock");
  const [sourceUrl, setSourceUrl] = useState("");
  const [minQuantity, setMinQuantity] = useState("");
  const [maxQuantity, setMaxQuantity] = useState("");
  const [submitting, setSubmitting] = useState(false);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();

    if (!supplierId) {
      push({ tone: "error", title: "No supplier is configured yet." });
      return;
    }

    const parsedPrice = Number(price);
    if (!Number.isFinite(parsedPrice) || parsedPrice < 0) {
      push({ tone: "error", title: "Enter a valid price." });
      return;
    }

    setSubmitting(true);

    try {
      const response = await adminFetch("/api/supplier/snapshots", {
        method: "POST",
        body: JSON.stringify({
          supplierId,
          externalProductId: externalProductId.trim(),
          productName: productName.trim(),
          price: parsedPrice,
          currency,
          stockStatus,
          minQuantity: minQuantity ? Number(minQuantity) : null,
          maxQuantity: maxQuantity ? Number(maxQuantity) : null,
          evidence: { sourceUrl: sourceUrl.trim() || null },
        }),
      });

      const payload = (await response.json()) as { error?: string };

      if (!response.ok) {
        push({
          tone: "error",
          title: "The observation could not be recorded",
          description: payload.error ?? "Please try again.",
        });
        setSubmitting(false);
        return;
      }

      push({ tone: "success", title: "Observation recorded" });

      setExternalProductId("");
      setProductName("");
      setPrice("");
      setSourceUrl("");
      setMinQuantity("");
      setMaxQuantity("");
      router.refresh();
    } catch {
      push({ tone: "error", title: "Could not reach the server" });
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <form onSubmit={handleSubmit} className="space-y-3">
      <div>
        <label
          htmlFor="externalProductId"
          className="text-[0.8125rem] font-medium text-[var(--nx-text-secondary)]"
        >
          Supplier product ID
        </label>
        <Input
          id="externalProductId"
          value={externalProductId}
          onChange={(event) => setExternalProductId(event.target.value)}
          placeholder="The identifier shown on the storefront"
          className="mt-1.5"
        />
      </div>

      <div>
        <label
          htmlFor="productName"
          className="text-[0.8125rem] font-medium text-[var(--nx-text-secondary)]"
        >
          Product name
        </label>
        <Input
          id="productName"
          value={productName}
          onChange={(event) => setProductName(event.target.value)}
          placeholder="The name shown on the storefront"
          className="mt-1.5"
        />
      </div>

      <div className="grid grid-cols-2 gap-3">
        <div>
          <label
            htmlFor="price"
            className="text-[0.8125rem] font-medium text-[var(--nx-text-secondary)]"
          >
            Price
          </label>
          <Input
            id="price"
            type="number"
            step="0.01"
            min="0"
            value={price}
            onChange={(event) => setPrice(event.target.value)}
            placeholder="0.00"
            className="mt-1.5"
          />
        </div>
        <div>
          <label
            htmlFor="currency"
            className="text-[0.8125rem] font-medium text-[var(--nx-text-secondary)]"
          >
            Currency
          </label>
          <Input
            id="currency"
            value={currency}
            onChange={(event) => setCurrency(event.target.value)}
            className="mt-1.5"
          />
        </div>
      </div>

      <div>
        <label
          htmlFor="stockStatus"
          className="text-[0.8125rem] font-medium text-[var(--nx-text-secondary)]"
        >
          Stock status
        </label>
        <Select
          id="stockStatus"
          value={stockStatus}
          onChange={(event) => setStockStatus(event.target.value)}
          options={STOCK_OPTIONS}
          className="mt-1.5"
        />
      </div>

      <div className="grid grid-cols-2 gap-3">
        <div>
          <label
            htmlFor="minQuantity"
            className="text-[0.8125rem] font-medium text-[var(--nx-text-secondary)]"
          >
            Min quantity
          </label>
          <Input
            id="minQuantity"
            type="number"
            min="1"
            value={minQuantity}
            onChange={(event) => setMinQuantity(event.target.value)}
            placeholder="—"
            className="mt-1.5"
          />
        </div>
        <div>
          <label
            htmlFor="maxQuantity"
            className="text-[0.8125rem] font-medium text-[var(--nx-text-secondary)]"
          >
            Max quantity
          </label>
          <Input
            id="maxQuantity"
            type="number"
            min="1"
            value={maxQuantity}
            onChange={(event) => setMaxQuantity(event.target.value)}
            placeholder="—"
            className="mt-1.5"
          />
        </div>
      </div>

      <div>
        <label
          htmlFor="sourceUrl"
          className="text-[0.8125rem] font-medium text-[var(--nx-text-secondary)]"
        >
          Source URL
        </label>
        <Input
          id="sourceUrl"
          value={sourceUrl}
          onChange={(event) => setSourceUrl(event.target.value)}
          placeholder="The page you looked at"
          className="mt-1.5"
        />
      </div>

      <Button type="submit" variant="primary" loading={submitting} className="w-full">
        Record observation
      </Button>
    </form>
  );
}
