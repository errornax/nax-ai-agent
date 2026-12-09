"use client";

import { useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { Select } from "@/components/ui/Select";
import { useToast } from "@/components/ui/Toast";
import { useAdminFetch } from "@/components/providers/useAdminFetch";
import { useFormat } from "@/components/providers/useFormat";
import { useTranslation } from "@/components/providers/I18nProvider";
import type { TranslationKey } from "@/lib/i18n/translations";

const STOCK_OPTIONS: Array<{ value: string; label: TranslationKey }> = [
  { value: "in_stock", label: "supplier.inStock" },
  { value: "out_of_stock", label: "supplier.outOfStock" },
  { value: "unlimited", label: "supplier.unlimited" },
  { value: "unknown", label: "supplier.unknownStock" },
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
  const format = useFormat();
  const adminFetch = useAdminFetch();
  const t = useTranslation();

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
      push({ tone: "error", title: t("supplier.noSupplier") });
      return;
    }

    const parsedPrice = Number(price);
    if (!Number.isFinite(parsedPrice) || parsedPrice < 0) {
      push({ tone: "error", title: t("supplier.invalidPrice") });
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
          title: t("supplier.observeFailed"),
          description: format.apiError(payload.error) ?? t("toast.tryAgain"),
        });
        setSubmitting(false);
        return;
      }

      push({ tone: "success", title: t("supplier.observed") });

      setExternalProductId("");
      setProductName("");
      setPrice("");
      setSourceUrl("");
      setMinQuantity("");
      setMaxQuantity("");
      router.refresh();
    } catch {
      push({ tone: "error", title: t("approval.offline") });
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
          {t("supplier.productId")}
        </label>
        <Input
          id="externalProductId"
          value={externalProductId}
          onChange={(event) => setExternalProductId(event.target.value)}
          placeholder={t("supplier.externalId")}
          className="mt-1.5"
        />
      </div>

      <div>
        <label
          htmlFor="productName"
          className="text-[0.8125rem] font-medium text-[var(--nx-text-secondary)]"
        >
          {t("supplier.productName")}
        </label>
        <Input
          id="productName"
          value={productName}
          onChange={(event) => setProductName(event.target.value)}
          placeholder={t("supplier.externalName")}
          className="mt-1.5"
        />
      </div>

      <div className="grid grid-cols-2 gap-3">
        <div>
          <label
            htmlFor="price"
            className="text-[0.8125rem] font-medium text-[var(--nx-text-secondary)]"
          >
            {t("supplier.price")}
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
            {t("supplier.currency")}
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
          {t("supplier.stockStatus")}
        </label>
        <Select
          id="stockStatus"
          value={stockStatus}
          onChange={(event) => setStockStatus(event.target.value)}
          options={STOCK_OPTIONS.map((option) => ({ value: option.value, label: t(option.label) }))}
          className="mt-1.5"
        />
      </div>

      <div className="grid grid-cols-2 gap-3">
        <div>
          <label
            htmlFor="minQuantity"
            className="text-[0.8125rem] font-medium text-[var(--nx-text-secondary)]"
          >
            {t("supplier.minQuantity")}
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
            {t("supplier.maxQuantity")}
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
          {t("supplier.sourceUrl")}
        </label>
        <Input
          id="sourceUrl"
          value={sourceUrl}
          onChange={(event) => setSourceUrl(event.target.value)}
          placeholder={t("supplier.sourcePage")}
          className="mt-1.5"
        />
      </div>

      <Button type="submit" variant="primary" loading={submitting} className="w-full">
        {t("supplier.recordObservation")}
      </Button>
    </form>
  );
}
