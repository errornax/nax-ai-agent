"use client";

import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { Select } from "@/components/ui/Select";
import { useToast } from "@/components/ui/Toast";
import { useAdminFetch } from "@/components/providers/useAdminFetch";

interface CandidateOrder {
  id: string;
  reference: string;
  totalAmount: number;
  currency: string;
  customerName: string;
  items: Array<{
    id: string;
    productId: string | null;
    name: string;
    quantity: number;
    unitPrice: number;
  }>;
}

interface SupplierProduct {
  productId: string;
  name: string;
  sku: string;
  externalProductId: string;
  latestPrice: number;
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
  const adminFetch = useAdminFetch();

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
    if (!order) return 0;
    const matching = order.items.filter(
      (item) => !product || item.productId === product.productId,
    );
    const total = matching.reduce(
      (sum, item) => sum + item.unitPrice * item.quantity,
      0,
    );
    return total || order.totalAmount;
  }, [order, product]);

  const totalCost = (Number(unitCost) || 0) * (Number(quantity) || 0);
  const profit = revenue - totalCost;
  const margin = revenue > 0 ? (profit / revenue) * 100 : 0;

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
          title: "The purchase request was not raised",
          description: payload.error ?? "Please try again.",
        });
        return;
      }

      push({
        tone: "success",
        title: "The purchase request was raised",
        description: "It now waits for an administrator's approval.",
      });

      setRationale("");
      router.refresh();
    } catch {
      push({ tone: "error", title: "Could not reach the server" });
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
          Raise a purchase request
        </h2>
        <p className="mt-0.5 text-[0.6875rem] text-[var(--nx-text-muted)]">
          Raising a request does not buy anything. It waits for an administrator&apos;s approval.
        </p>
      </div>

      <form onSubmit={submit} className="p-4">
        <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
          <div>
            <label
              htmlFor="pr-order"
              className="text-[0.8125rem] font-medium text-[var(--nx-text-secondary)]"
            >
              Customer order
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
              Supplier product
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
              Supplier product ID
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
              Quantity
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
              Supplier unit cost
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
              Rationale
            </label>
            <Input
              id="pr-rationale"
              type="text"
              value={rationale}
              onChange={(event) => setRationale(event.target.value)}
              placeholder="Why this product and price"
              className="mt-1.5"
            />
          </div>
        </div>

        {/* The costing summary, so the margin is visible before raising it. */}
        <dl className="mt-5 grid gap-px overflow-hidden rounded-[9px] bg-[var(--nx-border-subtle)] sm:grid-cols-4">
          <Summary label="Revenue" value={revenue} currency={order?.currency ?? "SAR"} />
          <Summary label="Total cost" value={totalCost} currency={order?.currency ?? "SAR"} />
          <Summary
            label="Expected profit"
            value={profit}
            currency={order?.currency ?? "SAR"}
            tone={profit < 0 ? "error" : undefined}
          />
          <div className="bg-[var(--nx-surface)] px-4 py-3">
            <dt className="nx-eyebrow">Margin</dt>
            <dd
              className={`mt-1 text-sm font-semibold tabular-nums ${
                margin < 0 ? "text-[var(--nx-error)]" : "text-[var(--nx-text)]"
              }`}
            >
              {margin.toFixed(1)}%
            </dd>
          </div>
        </dl>

        <div className="mt-4 flex justify-end">
          <Button type="submit" variant="primary" loading={submitting}>
            Raise purchase request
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
  value: number;
  currency: string;
  tone?: "error";
}) {
  return (
    <div className="bg-[var(--nx-surface)] px-4 py-3">
      <dt className="nx-eyebrow">{label}</dt>
      <dd
        className={`mt-1 text-sm font-semibold tabular-nums ${
          tone === "error" ? "text-[var(--nx-error)]" : "text-[var(--nx-text)]"
        }`}
      >
        {value.toFixed(2)} {currency}
      </dd>
    </div>
  );
}
