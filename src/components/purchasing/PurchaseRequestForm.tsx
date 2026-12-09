"use client";

import { useMemo, useState } from "react";
import {
  marginPercent,
  moneyIsNegative,
  moneyIsZero,
  mulMoney,
  subMoney,
  sumMoney,
} from "@/lib/money";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { Select } from "@/components/ui/Select";
import { useToast } from "@/components/ui/Toast";
import { useAdminFetch } from "@/components/providers/useAdminFetch";
import { useFormat } from "@/components/providers/useFormat";
import { useTranslation } from "@/components/providers/I18nProvider";

interface CandidateOrder {
  id: string;
  reference: string;
  totalAmount: string;
  currency: string;
  customerName: string;
  items: Array<{
    id: string;
    productId: string | null;
    name: string;
    quantity: number;
    unitPrice: string;
  }>;
}

interface SupplierProduct {
  productId: string;
  name: string;
  sku: string;
  externalProductId: string;
  latestPrice: string;
  currency: string;
}

/**
 * The purchase request form.
 *
 * The operator confirms the supplier product, the price and the quantity, and
 * the form shows the resulting cost, the expected profit and the margin
 * before the request is raised. Raising a request does not buy anything —
 * the administrator still has to approve it.
 */
export function PurchaseRequestForm({
  orders,
  products,
  supplierId,
}: {
  orders: CandidateOrder[];
  products: SupplierProduct[];
  supplierId: string;
}) {
  const router = useRouter();
  const { push } = useToast();
  const { apiError, percent } = useFormat();
  const adminFetch = useAdminFetch();
  const t = useTranslation();

  const [orderId, setOrderId] = useState(orders[0]?.id ?? "");
  const [productId, setProductId] = useState(products[0]?.productId ?? "");
  const [externalProductId, setExternalProductId] = useState(
    products[0]?.externalProductId ?? "",
  );
  const [quantity, setQuantity] = useState("1");
  const [unitCost, setUnitCost] = useState(products[0]?.latestPrice?.toString() ?? "");
  const [rationale, setRationale] = useState("");
  const [submitting, setSubmitting] = useState(false);

  const order = orders.find((candidate) => candidate.id === orderId);
  const product = products.find((candidate) => candidate.productId === productId);

  // The revenue is what the customer paid for the matching items.
  const revenue = useMemo(() => {
    if (!order) return "0.00";
    const matching = order.items.filter(
      (item) => !product || item.productId === product.productId,
    );
    const total = sumMoney(matching.map((item) => mulMoney(item.unitPrice, item.quantity)));
    return moneyIsZero(total) ? order.totalAmount : total;
  }, [order, product]);

  const quantityValue = Number(quantity);
  const totalCost =
    Number.isInteger(quantityValue) && quantityValue > 0 ? mulMoney(unitCost || 0, quantityValue) : "0.00";
  const profit = subMoney(revenue, totalCost);
  const margin = marginPercent(profit, revenue);

  function selectProduct(value: string) {
    setProductId(value);
    const chosen = products.find((candidate) => candidate.productId === value);
    if (chosen) {
      setExternalProductId(chosen.externalProductId);
      setUnitCost(chosen.latestPrice.toString());
    }
  }

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    setSubmitting(true);

    try {
      const response = await adminFetch("/api/purchases/requests", {
        method: "POST",
        body: JSON.stringify({
          orderId,
          supplierId,
          productId,
          quantity: Number(quantity),
          unitCost: Number(unitCost),
          externalProductId,
          rationale: rationale || undefined,
          currency: order?.currency,
        }),
      });

      const payload = (await response.json()) as { error?: string };

      if (!response.ok) {
        push({
          tone: "error",
          title: t("purchase.raiseFailed"),
          description: apiError(payload.error) ?? t("toast.tryAgain"),
        });
        return;
      }

      push({
        tone: "success",
        title: t("purchase.raised"),
        description: t("purchase.raisedBody"),
      });

      setRationale("");
      router.refresh();
    } catch {
      push({ tone: "error", title: t("approval.offline") });
    } finally {
      setSubmitting(false);
    }
  }

  if (orders.length === 0 || products.length === 0) {
    return null;
  }

  return (
    <section className="nx-panel overflow-hidden">
      <div className="border-b border-[var(--nx-border)] px-4 py-3">
        <h2 className="text-[0.8125rem] font-semibold text-[var(--nx-text)]">
          {t("purchase.raiseTitle")}
        </h2>
        <p className="mt-0.5 text-[0.6875rem] text-[var(--nx-text-muted)]">
          {t("purchase.raiseBody")}
        </p>
      </div>

      <form onSubmit={submit} className="p-4">
        <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
          <div>
            <label
              htmlFor="pr-order"
              className="text-[0.8125rem] font-medium text-[var(--nx-text-secondary)]"
            >
              {t("purchase.customerOrder")}
            </label>
            <Select
              id="pr-order"
              value={orderId}
              onChange={(event) => setOrderId(event.target.value)}
              options={orders.map((candidate) => ({
                value: candidate.id,
                label: `${candidate.reference} — ${candidate.customerName}`,
              }))}
              className="mt-1.5"
            />
          </div>

          <div>
            <label
              htmlFor="pr-product"
              className="text-[0.8125rem] font-medium text-[var(--nx-text-secondary)]"
            >
              {t("purchase.supplierProduct")}
            </label>
            <Select
              id="pr-product"
              value={productId}
              onChange={(event) => selectProduct(event.target.value)}
              options={products.map((candidate) => ({
                value: candidate.productId,
                label: `${candidate.name} (${candidate.sku})`,
              }))}
              className="mt-1.5"
            />
          </div>

          <div>
            <label
              htmlFor="pr-external-id"
              className="text-[0.8125rem] font-medium text-[var(--nx-text-secondary)]"
            >
              {t("supplier.productId")}
            </label>
            <Input
              id="pr-external-id"
              type="text"
              required
              value={externalProductId}
              onChange={(event) => setExternalProductId(event.target.value)}
              className="mt-1.5"
            />
          </div>

          <div>
            <label
              htmlFor="pr-quantity"
              className="text-[0.8125rem] font-medium text-[var(--nx-text-secondary)]"
            >
              {t("common.quantity")}
            </label>
            <Input
              id="pr-quantity"
              type="number"
              min={1}
              required
              value={quantity}
              onChange={(event) => setQuantity(event.target.value)}
              className="mt-1.5"
            />
          </div>

          <div>
            <label
              htmlFor="pr-cost"
              className="text-[0.8125rem] font-medium text-[var(--nx-text-secondary)]"
            >
              {t("purchase.unitCost")}
            </label>
            <Input
              id="pr-cost"
              type="number"
              min={0}
              step="0.01"
              required
              value={unitCost}
              onChange={(event) => setUnitCost(event.target.value)}
              className="mt-1.5"
            />
          </div>

          <div>
            <label
              htmlFor="pr-rationale"
              className="text-[0.8125rem] font-medium text-[var(--nx-text-secondary)]"
            >
              {t("purchase.rationaleLabel")}
            </label>
            <Input
              id="pr-rationale"
              type="text"
              value={rationale}
              onChange={(event) => setRationale(event.target.value)}
              placeholder={t("purchase.rationale")}
              className="mt-1.5"
            />
          </div>
        </div>

        {/* The costing summary, so the margin is visible before raising it. */}
        <dl className="mt-5 grid gap-px overflow-hidden rounded-[9px] bg-[var(--nx-border-subtle)] sm:grid-cols-4">
          <Summary label={t("purchase.revenue")} value={revenue} currency={order?.currency ?? "SAR"} />
          <Summary label={t("purchase.totalCost")} value={totalCost} currency={order?.currency ?? "SAR"} />
          <Summary
            label={t("purchase.expectedProfit")}
            value={profit}
            currency={order?.currency ?? "SAR"}
            tone={moneyIsNegative(profit) ? "error" : undefined}
          />
          <div className="bg-[var(--nx-surface)] px-4 py-3">
            <dt className="nx-eyebrow">{t("common.margin")}</dt>
            <dd
              className={`mt-1 text-sm font-semibold tabular-nums ${
                moneyIsNegative(margin) ? "text-[var(--nx-error)]" : "text-[var(--nx-text)]"
              }`}
            >
              {percent(margin)}
            </dd>
          </div>
        </dl>

        <div className="mt-4 flex justify-end">
          <Button type="submit" variant="primary" loading={submitting}>
            {t("purchase.raise")}
          </Button>
        </div>
      </form>
    </section>
  );
}

function Summary({
  label,
  value,
  currency,
  tone,
}: {
  label: string;
  value: string;
  currency: string;
  tone?: "error";
}) {
  const { money } = useFormat();

  return (
    <div className="bg-[var(--nx-surface)] px-4 py-3">
      <dt className="nx-eyebrow">{label}</dt>
      <dd
        className={`mt-1 text-sm font-semibold tabular-nums ${
          tone === "error" ? "text-[var(--nx-error)]" : "text-[var(--nx-text)]"
        }`}
      >
        {money(value, currency)}
      </dd>
    </div>
  );
}
