"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { StatusBadge } from "@/components/ui/StatusBadge";
import { Dialog } from "@/components/ui/Dialog";
import { useToast } from "@/components/ui/Toast";
import { useAdminFetch } from "@/components/providers/useAdminFetch";

interface PendingItem {
  order: {
    id: string;
    reference: string;
    status: string;
    totalAmount: number;
    currency: string;
    customer: { name: string; email: string };
    items: Array<{ id: string; name: string; quantity: number; unitPrice: number }>;
    payments: Array<{
      id: string;
      provider: string;
      amount: number;
      currency: string;
      status: string;
      gatewayReference: string | null;
      verificationMethod: string | null;
      transferReference: string | null;
    }>;
    purchase: {
      id: string;
      amount: number;
      currency: string;
      status: string;
      supplier: { name: string };
    } | null;
    inspections: Array<{ id: string; status: string; rejectionReason: string | null }>;
    codes: Array<{ id: string }>;
  };
  stage: "payment_approval" | "purchase_approval" | "delivery_authorization";
}

const STAGE_LABELS: Record<PendingItem["stage"], string> = {
  payment_approval: "Payment approval",
  purchase_approval: "Purchase approval",
  delivery_authorization: "Delivery authorisation",
};

/**
 * The queue of decisions waiting for the administrator.
 *
 * Each item shows the evidence behind the decision, and every action asks
 * for a reason before it can be submitted.
 */
export function ApprovalQueue({ items }: { items: PendingItem[] }) {
  const router = useRouter();
  const { push } = useToast();
  const adminFetch = useAdminFetch();

  const [pending, setPending] = useState<PendingItem | null>(null);
  const [decision, setDecision] = useState<"approve" | "reject" | "request_evidence" | "manual_review">(
    "approve",
  );
  const [reason, setReason] = useState("");
  const [submitting, setSubmitting] = useState(false);

  function openDecision(item: PendingItem) {
    setPending(item);
    setDecision("approve");
    setReason("");
  }

  async function submitDecision() {
    if (!pending) return;

    if (reason.trim().length === 0) {
      push({ tone: "error", title: "A decision reason is required" });
      return;
    }

    setSubmitting(true);

    try {
      const response = await adminFetch("/api/approvals/decide", {
        method: "POST",
        body: JSON.stringify({
          orderId: pending.order.id,
          stage: pending.stage,
          decision,
          reason: reason.trim(),
        }),
      });

      const payload = (await response.json()) as { error?: string };

      if (!response.ok) {
        push({
          tone: "error",
          title: "The decision could not be recorded",
          description: payload.error ?? "Please try again.",
        });
        setSubmitting(false);
        return;
      }

      push({
        tone: "success",
        title: "Decision recorded",
        description: `${STAGE_LABELS[pending.stage]}: ${decision.replace(/_/g, " ")}.`,
      });

      setPending(null);
      router.refresh();
    } catch {
      push({ tone: "error", title: "Could not reach the server" });
    } finally {
      setSubmitting(false);
    }
  }

  if (items.length === 0) {
    return (
      <section className="nx-panel mb-4 p-8 text-center">
        <p className="text-sm font-medium text-[var(--nx-text)]">Nothing is waiting for a decision</p>
        <p className="mt-1 text-xs text-[var(--nx-text-muted)]">
          Orders appear here when they reach a gate.
        </p>
      </section>
    );
  }

  return (
    <>
      <div className="mb-4 space-y-3">
        {items.map((item) => {
          const payment = item.order.payments[0];
          const isPayment = item.stage === "payment_approval";
          const isPurchase = item.stage === "purchase_approval";
          const isDelivery = item.stage === "delivery_authorization";

          return (
            <article key={item.order.id} className="nx-panel p-5">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <a
                      href={`/orders/${item.order.id}`}
                      className="font-mono text-sm font-semibold text-[var(--nx-accent)] transition hover:underline"
                    >
                      {item.order.reference}
                    </a>
                    <StatusBadge tone="accent" dot>
                      {STAGE_LABELS[item.stage]}
                    </StatusBadge>
                  </div>
                  <p className="mt-1 text-xs text-[var(--nx-text-muted)]">
                    {item.order.customer.name} · {item.order.customer.email}
                  </p>
                </div>

                <p className="text-sm font-semibold tabular-nums text-[var(--nx-text)]">
                  {item.order.totalAmount.toFixed(2)} {item.order.currency}
                </p>
              </div>

              {/* Products */}
              <ul className="mt-4 space-y-1 border-t border-[var(--nx-border-subtle)] pt-3">
                {item.order.items.map((line) => (
                  <li key={line.id} className="text-xs text-[var(--nx-text-secondary)]">
                    {line.name} × {line.quantity} —{" "}
                    <span className="tabular-nums">
                      {(line.unitPrice * line.quantity).toFixed(2)} {item.order.currency}
                    </span>
                  </li>
                ))}
              </ul>

              {/* Evidence, per gate */}
              <div className="mt-3 rounded-[9px] border border-[var(--nx-border)] bg-[var(--nx-surface-inset)] p-3.5">
                {isPayment && (
                  <dl className="grid gap-x-6 gap-y-2 text-xs sm:grid-cols-2">
                    <div className="flex justify-between gap-3">
                      <dt className="text-[var(--nx-text-muted)]">Expected</dt>
                      <dd className="tabular-nums text-[var(--nx-text)]">
                        {item.order.totalAmount.toFixed(2)} {item.order.currency}
                      </dd>
                    </div>
                    <div className="flex justify-between gap-3">
                      <dt className="text-[var(--nx-text-muted)]">Received</dt>
                      <dd className="tabular-nums text-[var(--nx-text)]">
                        {payment ? `${payment.amount.toFixed(2)} ${payment.currency}` : "—"}
                      </dd>
                    </div>
                    <div className="flex justify-between gap-3">
                      <dt className="text-[var(--nx-text-muted)]">Method</dt>
                      <dd className="text-[var(--nx-text)]">
                        {payment ? (payment.provider === "urpay" ? "urpay" : "Al Rajhi Bank") : "—"}
                      </dd>
                    </div>
                    <div className="flex justify-between gap-3">
                      <dt className="text-[var(--nx-text-muted)]">Transaction ref</dt>
                      <dd className="font-mono text-[var(--nx-text)]">
                        {payment?.gatewayReference ?? "—"}
                      </dd>
                    </div>
                    <div className="flex justify-between gap-3">
                      <dt className="text-[var(--nx-text-muted)]">Verified via</dt>
                      <dd className="text-[var(--nx-text)]">
                        {payment?.verificationMethod?.replace(/_/g, " ") ?? "—"}
                      </dd>
                    </div>
                    <div className="flex justify-between gap-3">
                      <dt className="text-[var(--nx-text-muted)]">Payment status</dt>
                      <dd className="text-[var(--nx-text)]">
                        {payment?.status.replace(/_/g, " ").toLowerCase() ?? "—"}
                      </dd>
                    </div>
                  </dl>
                )}

                {isPurchase && item.order.purchase && (
                  <dl className="grid gap-x-6 gap-y-2 text-xs sm:grid-cols-2">
                    <div className="flex justify-between gap-3">
                      <dt className="text-[var(--nx-text-muted)]">Supplier</dt>
                      <dd className="text-[var(--nx-text)]">{item.order.purchase.supplier.name}</dd>
                    </div>
                    <div className="flex justify-between gap-3">
                      <dt className="text-[var(--nx-text-muted)]">Total cost</dt>
                      <dd className="tabular-nums text-[var(--nx-text)]">
                        {item.order.purchase.amount.toFixed(2)} {item.order.purchase.currency}
                      </dd>
                    </div>
                    <div className="flex justify-between gap-3">
                      <dt className="text-[var(--nx-text-muted)]">Expected margin</dt>
                      <dd className="tabular-nums text-[var(--nx-text)]">
                        {(
                          item.order.totalAmount -
                          (item.order.purchase.amount /
                            item.order.items.reduce((sum, line) => sum + line.quantity, 0))
                        ).toFixed(2)}{" "}
                        {item.order.currency}
                      </dd>
                    </div>
                    <div className="flex justify-between gap-3">
                      <dt className="text-[var(--nx-text-muted)]">Purchase status</dt>
                      <dd className="text-[var(--nx-text)]">{item.order.purchase.status}</dd>
                    </div>
                  </dl>
                )}

                {isDelivery && (
                  <dl className="grid gap-x-6 gap-y-2 text-xs sm:grid-cols-2">
                    <div className="flex justify-between gap-3">
                      <dt className="text-[var(--nx-text-muted)]">Payment approved</dt>
                      <dd className="text-[var(--nx-text)]">
                        {item.order.payments[0]?.status === "ADMIN_APPROVED" ? "Yes" : "No"}
                      </dd>
                    </div>
                    <div className="flex justify-between gap-3">
                      <dt className="text-[var(--nx-text-muted)]">Purchase confirmed</dt>
                      <dd className="text-[var(--nx-text)]">
                        {item.order.purchase?.status ?? "Not yet"}
                      </dd>
                    </div>
                    <div className="flex justify-between gap-3">
                      <dt className="text-[var(--nx-text-muted)]">Codes available</dt>
                      <dd className="text-[var(--nx-text)]">{item.order.codes.length}</dd>
                    </div>
                    <div className="flex justify-between gap-3">
                      <dt className="text-[var(--nx-text-muted)]">Quality check</dt>
                      <dd className="text-[var(--nx-text)]">
                        {item.order.inspections[0]?.status ?? "not inspected"}
                      </dd>
                    </div>
                    <div className="flex justify-between gap-3 sm:col-span-2">
                      <dt className="text-[var(--nx-text-muted)]">Destination</dt>
                      <dd className="font-mono text-[var(--nx-text)]">
                        {item.order.customer.email}
                      </dd>
                    </div>
                  </dl>
                )}
              </div>

              <div className="mt-4 flex justify-end">
                <Button type="button" variant="primary" onClick={() => openDecision(item)}>
                  Review and decide
                </Button>
              </div>
            </article>
          );
        })}
      </div>

      <Dialog
        open={pending !== null}
        onClose={() => setPending(null)}
        title={pending ? STAGE_LABELS[pending.stage] : ""}
        description={
          pending
            ? `Order ${pending.order.reference} for ${pending.order.customer.name}. Your decision and reason are recorded against your administrator account.`
            : ""
        }
        footer={
          <>
            <Button variant="ghost" onClick={() => setPending(null)} disabled={submitting}>
              Cancel
            </Button>
            <Button
              variant={decision === "reject" ? "danger" : "primary"}
              onClick={submitDecision}
              loading={submitting}
            >
              Record decision
            </Button>
          </>
        }
      >
        <div className="space-y-3">
          <div className="flex flex-wrap gap-2">
            {(
              [
                ["approve", "Approve"],
                ["reject", "Reject"],
                ["request_evidence", "Request more evidence"],
                ["manual_review", "Send for manual review"],
              ] as const
            ).map(([value, label]) => (
              <button
                key={value}
                type="button"
                onClick={() => setDecision(value)}
                className={`rounded-[9px] border px-3 py-1.5 text-xs font-medium transition ${
                  decision === value
                    ? "border-[var(--nx-accent)] bg-[var(--nx-accent-muted)] text-[var(--nx-accent)]"
                    : "border-[var(--nx-border-strong)] text-[var(--nx-text-secondary)] hover:border-[var(--nx-accent-border)]"
                }`}
              >
                {label}
              </button>
            ))}
          </div>

          <div>
            <label
              htmlFor="decision-reason"
              className="text-[0.8125rem] font-medium text-[var(--nx-text-secondary)]"
            >
              Reason for the decision
            </label>
            <Input
              id="decision-reason"
              value={reason}
              onChange={(event) => setReason(event.target.value)}
              placeholder="Explain what you checked and why…"
              className="mt-1.5"
            />
          </div>
        </div>
      </Dialog>
    </>
  );
}
