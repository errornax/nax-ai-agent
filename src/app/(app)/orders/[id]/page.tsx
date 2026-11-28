import Link from "next/link";
import { prisma } from "@/lib/prisma";
import { requireSession } from "@/modules/auth/guards";
import { readOrderAuditHistory } from "@/lib/audit";
import { PageHeader } from "@/components/layout/PageHeader";
import { StatusBadge } from "@/components/ui/StatusBadge";
import { EmptyState } from "@/components/ui/EmptyState";
import { OrderTimeline } from "@/components/orders/OrderTimeline";
import { OrderNoteForm } from "@/components/orders/OrderNoteForm";
import {
  HAPPY_PATH,
  STATUS_LABELS,
  isFailureStatus,
  type OrderStatus,
} from "@/lib/workflow/order-state-machine";
import type { BadgeTone } from "@/components/ui/StatusBadge";

export const dynamic = "force-dynamic";

function orderTone(status: string): BadgeTone {
  if (isFailureStatus(status)) {
    return status === "CANCELLED" ? "neutral" : status === "REFUND_PENDING" ? "warning" : "error";
  }
  if (status === "COMPLETED" || status === "DELIVERED") return "success";
  if (status.startsWith("AWAITING_") || status.endsWith("_APPROVED") || status === "DELIVERY_AUTHORIZED") {
    return "accent";
  }
  if (status === "PAYMENT_UNDER_VERIFICATION" || status === "QUALITY_CHECK") return "info";
  return "neutral";
}

export default async function OrderDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  await requireSession();

  const { id } = await params;

  const order = await prisma.order.findUnique({
    where: { id },
    include: {
      customer: true,
      items: true,
      payments: true,
      approvals: { include: { actor: { select: { name: true } } } },
      purchase: { include: { supplier: true } },
      inspections: true,
      codes: true,
      deliveries: true,
    },
  });

  if (!order) {
    return (
      <div>
        <PageHeader title="Order not found" breadcrumbs={[{ label: "Orders", href: "/orders" }]} />
        <div className="nx-panel">
          <EmptyState
            title="This order does not exist"
            description="It may have been removed, or the link is incorrect."
            action={
              <Link href="/orders" className="text-sm text-[var(--nx-accent)] hover:underline">
                Back to orders
              </Link>
            }
          />
        </div>
      </div>
    );
  }

  const audit = await readOrderAuditHistory(order.id);
  const status = order.status as OrderStatus;

  return (
    <div>
      <PageHeader
        title={order.reference}
        description={`${order.customer.name} · ${order.customer.email}`}
        breadcrumbs={[{ label: "Orders", href: "/orders" }, { label: order.reference }]}
        actions={
          <StatusBadge tone={orderTone(order.status)} dot>
            {STATUS_LABELS[status] ?? order.status}
          </StatusBadge>
        }
        meta={
          <dl className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <div className="nx-panel p-4">
              <dt className="nx-eyebrow">Total</dt>
              <dd className="mt-1.5 text-lg font-semibold tabular-nums text-[var(--nx-text)]">
                {order.totalAmount.toFixed(2)} {order.currency}
              </dd>
            </div>
            <div className="nx-panel p-4">
              <dt className="nx-eyebrow">Expected payment</dt>
              <dd className="mt-1.5 text-lg font-semibold tabular-nums text-[var(--nx-text)]">
                {(order.expectedAmount ?? order.totalAmount).toFixed(2)} {order.currency}
              </dd>
            </div>
            <div className="nx-panel p-4">
              <dt className="nx-eyebrow">Payment method</dt>
              <dd className="mt-1.5 text-sm text-[var(--nx-text)]">
                {order.payments[0]
                  ? order.payments[0].provider === "urpay"
                    ? "urpay transfer"
                    : "Al Rajhi Bank transfer"
                  : "—"}
              </dd>
            </div>
            <div className="nx-panel p-4">
              <dt className="nx-eyebrow">Placed</dt>
              <dd className="mt-1.5 text-sm text-[var(--nx-text)]">
                {new Date(order.createdAt).toLocaleString()}
              </dd>
            </div>
          </dl>
        }
      />

      <div className="grid gap-4 xl:grid-cols-[1fr_20rem]">
        <div className="space-y-4">
          {/* Timeline */}
          <section className="nx-panel p-5">
            <h2 className="text-[0.8125rem] font-semibold text-[var(--nx-text)]">
              Activity timeline
            </h2>
            <div className="mt-4">
              <OrderTimeline status={order.status} audit={audit} />
            </div>
          </section>

          {/* Products */}
          <section className="nx-panel overflow-hidden">
            <div className="border-b border-[var(--nx-border)] px-4 py-3">
              <h2 className="text-[0.8125rem] font-semibold text-[var(--nx-text)]">Products</h2>
            </div>
            <ul className="divide-y divide-[var(--nx-border-subtle)]">
              {order.items.map((item) => (
                <li key={item.id} className="flex items-center justify-between gap-3 px-4 py-3">
                  <div className="min-w-0">
                    <p className="text-sm text-[var(--nx-text)]">{item.name}</p>
                    <p className="mt-0.5 text-xs text-[var(--nx-text-muted)]">
                      Quantity {item.quantity} · {item.unitPrice.toFixed(2)} {order.currency} each
                    </p>
                  </div>
                  <p className="shrink-0 text-sm tabular-nums text-[var(--nx-text)]">
                    {(item.unitPrice * item.quantity).toFixed(2)}
                  </p>
                </li>
              ))}
            </ul>
          </section>

          {/* Internal notes */}
          <section className="nx-panel p-5">
            <h2 className="text-[0.8125rem] font-semibold text-[var(--nx-text)]">
              Internal notes
            </h2>
            <p className="mt-1 text-xs text-[var(--nx-text-muted)]">
              Never shown to the customer.
            </p>

            {order.internalNotes ? (
              <div className="mt-3 max-h-64 overflow-y-auto whitespace-pre-line rounded-[9px] border border-[var(--nx-border)] bg-[var(--nx-surface-inset)] p-3 text-[0.8125rem] leading-relaxed text-[var(--nx-text-secondary)]">
                {order.internalNotes}
              </div>
            ) : (
              <p className="mt-3 text-[0.8125rem] text-[var(--nx-text-subtle)]">
                No notes yet.
              </p>
            )}

            <div className="mt-4">
              <OrderNoteForm orderId={order.id} />
            </div>
          </section>
        </div>

        {/* Sidebar */}
        <aside className="space-y-4">
          <section className="nx-panel p-4">
            <h2 className="text-[0.8125rem] font-semibold text-[var(--nx-text)]">Customer</h2>
            <dl className="mt-3 space-y-2.5 text-[0.8125rem]">
              <div className="flex justify-between gap-3">
                <dt className="text-[var(--nx-text-muted)]">Name</dt>
                <dd className="text-end text-[var(--nx-text)]">{order.customer.name}</dd>
              </div>
              <div className="flex justify-between gap-3">
                <dt className="text-[var(--nx-text-muted)]">Email</dt>
                <dd className="text-end font-mono text-xs text-[var(--nx-text)]">
                  {order.customer.email}
                </dd>
              </div>
              <div className="flex justify-between gap-3">
                <dt className="text-[var(--nx-text-muted)]">Status</dt>
                <dd className="text-end text-[var(--nx-text)]">{order.customer.status}</dd>
              </div>
              <div className="flex justify-between gap-3">
                <dt className="text-[var(--nx-text-muted)]">Registered</dt>
                <dd className="text-end text-[var(--nx-text)]">
                  {new Date(order.customer.createdAt).toLocaleDateString()}
                </dd>
              </div>
            </dl>
            <Link
              href={`/customers/${order.customerId}`}
              className="mt-3 inline-block text-xs text-[var(--nx-accent)] hover:underline"
            >
              View customer →
            </Link>
          </section>

          <section className="nx-panel p-4">
            <h2 className="text-[0.8125rem] font-semibold text-[var(--nx-text)]">Payments</h2>
            {order.payments.length === 0 ? (
              <p className="mt-2 text-xs text-[var(--nx-text-subtle)]">None recorded</p>
            ) : (
              <ul className="mt-3 space-y-2.5 text-[0.8125rem]">
                {order.payments.map((payment) => (
                  <li key={payment.id} className="rounded-[9px] border border-[var(--nx-border)] bg-[var(--nx-surface-inset)] p-2.5">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[var(--nx-text)]">
                        {payment.provider === "urpay" ? "urpay" : "Al Rajhi"}
                      </span>
                      <StatusBadge
                        tone={
                          payment.status === "verified"
                            ? "success"
                            : payment.status === "failed"
                              ? "error"
                              : "neutral"
                        }
                      >
                        {payment.status}
                      </StatusBadge>
                    </div>
                    <p className="mt-1 text-xs tabular-nums text-[var(--nx-text-muted)]">
                      {payment.amount.toFixed(2)} {payment.currency}
                      {payment.gatewayReference ? ` · ${payment.gatewayReference}` : ""}
                    </p>
                    {payment.verificationMethod && (
                      <p className="mt-0.5 text-[0.6875rem] text-[var(--nx-text-subtle)]">
                        via {payment.verificationMethod}
                      </p>
                    )}
                  </li>
                ))}
              </ul>
            )}
          </section>

          <section className="nx-panel p-4">
            <h2 className="text-[0.8125rem] font-semibold text-[var(--nx-text)]">
              Administrator gates
            </h2>
            {order.approvals.length === 0 ? (
              <p className="mt-2 text-xs text-[var(--nx-text-subtle)]">None recorded</p>
            ) : (
              <ul className="mt-3 space-y-2.5 text-[0.8125rem]">
                {order.approvals.map((approval) => (
                  <li key={approval.id}>
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[var(--nx-text)]">{approval.stage}</span>
                      <StatusBadge
                        tone={
                          approval.status === "approved"
                            ? "success"
                            : approval.status === "rejected"
                              ? "error"
                              : "warning"
                        }
                      >
                        {approval.status}
                      </StatusBadge>
                    </div>
                    {approval.actor && (
                      <p className="mt-0.5 text-xs text-[var(--nx-text-muted)]">
                        {approval.actor.name}
                        {approval.decidedAt
                          ? ` · ${new Date(approval.decidedAt).toLocaleString()}`
                          : ""}
                      </p>
                    )}
                    {approval.decisionNote && (
                      <p className="mt-0.5 text-xs italic text-[var(--nx-text-subtle)]">
                        {approval.decisionNote}
                      </p>
                    )}
                  </li>
                ))}
              </ul>
            )}
          </section>

          {order.purchase && (
            <section className="nx-panel p-4">
              <h2 className="text-[0.8125rem] font-semibold text-[var(--nx-text)]">Purchase</h2>
              <dl className="mt-3 space-y-2 text-[0.8125rem]">
                <div className="flex justify-between gap-3">
                  <dt className="text-[var(--nx-text-muted)]">Supplier</dt>
                  <dd className="text-end text-[var(--nx-text)]">{order.purchase.supplier.name}</dd>
                </div>
                <div className="flex justify-between gap-3">
                  <dt className="text-[var(--nx-text-muted)]">Amount</dt>
                  <dd className="text-end tabular-nums text-[var(--nx-text)]">
                    {order.purchase.amount.toFixed(2)} {order.purchase.currency}
                  </dd>
                </div>
                <div className="flex justify-between gap-3">
                  <dt className="text-[var(--nx-text-muted)]">Status</dt>
                  <dd className="text-end text-[var(--nx-text)]">{order.purchase.status}</dd>
                </div>
              </dl>
            </section>
          )}

          <section className="nx-panel p-4">
            <h2 className="text-[0.8125rem] font-semibold text-[var(--nx-text)]">
              Audit history
            </h2>
            {audit.length === 0 ? (
              <p className="mt-2 text-xs text-[var(--nx-text-subtle)]">No entries</p>
            ) : (
              <ul className="nx-scroll mt-3 max-h-72 space-y-2.5 overflow-y-auto">
                {audit.map((entry) => (
                  <li key={entry.id} className="text-xs">
                    <p className="font-mono text-[var(--nx-accent)]">{entry.action}</p>
                    <p className="mt-0.5 text-[var(--nx-text-subtle)]">
                      {new Date(entry.createdAt).toLocaleString()}
                    </p>
                  </li>
                ))}
              </ul>
            )}
          </section>
        </aside>
      </div>
    </div>
  );
}
