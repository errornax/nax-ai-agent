import { prisma } from "@/lib/prisma";
import { requireSession } from "@/modules/auth/guards";
import { PageHeader } from "@/components/layout/PageHeader";
import { StatusBadge } from "@/components/ui/StatusBadge";
import { EmptyState } from "@/components/ui/EmptyState";
import { OrderFilters } from "@/components/orders/OrderFilters";
import {
  HAPPY_PATH,
  STATUS_LABELS,
  isFailureStatus,
  type OrderStatus,
} from "@/lib/workflow/order-state-machine";
import type { BadgeTone } from "@/components/ui/StatusBadge";

export const dynamic = "force-dynamic";

interface OrdersPageProps {
  searchParams: Promise<{ q?: string; status?: string }>;
}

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

export default async function OrdersPage({ searchParams }: OrdersPageProps) {
  await requireSession();

  const params = await searchParams;
  const query = params.q?.trim() ?? "";
  const status = params.status?.trim() ?? "";

  const orders = await prisma.order.findMany({
    include: {
      customer: true,
      items: true,
      payments: { orderBy: { createdAt: "desc" }, take: 1 },
    },
    where: {
      ...(status ? { status } : {}),
      ...(query
        ? {
            OR: [
              { reference: { contains: query } },
              { customer: { name: { contains: query } } },
              { customer: { email: { contains: query } } },
            ],
          }
        : {}),
    },
    orderBy: { createdAt: "desc" },
  });

  return (
    <div>
      <PageHeader
        title="Orders"
        description="Every order passes through the audited workflow state machine. No order can skip an administrator gate."
        breadcrumbs={[{ label: "Orders" }]}
        actions={
          <span className="nexus-badge text-[var(--nx-text-muted)]">
            {orders.length} order{orders.length === 1 ? "" : "s"}
          </span>
        }
      />

      <div className="mb-4">
        <OrderFilters statuses={HAPPY_PATH.map((s) => ({ value: s, label: STATUS_LABELS[s as OrderStatus] }))} />
      </div>

      {orders.length === 0 ? (
        <div className="nx-panel">
          <EmptyState
            title="No orders found"
            description={
              query || status
                ? "No order matches the current filter."
                : "Orders appear here once customers place them."
            }
          />
        </div>
      ) : (
        <div className="space-y-3">
          {orders.map((order) => {
            const stageIndex = HAPPY_PATH.indexOf(order.status as OrderStatus);

            return (
              <article key={order.id} className="nx-panel p-5">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <a
                        href={`/orders/${order.id}`}
                        className="font-mono text-sm font-semibold text-[var(--nx-accent)] transition hover:underline"
                      >
                        {order.reference}
                      </a>
                      <StatusBadge tone={orderTone(order.status)} dot>
                        {STATUS_LABELS[order.status as OrderStatus] ?? order.status}
                      </StatusBadge>
                    </div>
                    <p className="mt-1 text-xs text-[var(--nx-text-muted)]">
                      {order.customer.name} · {order.customer.email}
                    </p>
                  </div>

                  <div className="text-end">
                    <p className="text-sm font-semibold tabular-nums text-[var(--nx-text)]">
                      {order.totalAmount.toFixed(2)} {order.currency}
                    </p>
                    <p className="mt-0.5 text-xs text-[var(--nx-text-subtle)]">
                      {order.payments[0]
                        ? order.payments[0].provider === "urpay"
                          ? "urpay transfer"
                          : "Al Rajhi Bank transfer"
                        : "No payment recorded"}
                    </p>
                  </div>
                </div>

                {/* Progress */}
                <div className="mt-4">
                  <div className="flex gap-1">
                    {HAPPY_PATH.map((step, index) => (
                      <span
                        key={step}
                        title={STATUS_LABELS[step as OrderStatus]}
                        className={`h-1 flex-1 rounded-full ${
                          index <= stageIndex
                            ? isFailureStatus(order.status)
                              ? "bg-[var(--nx-error)]"
                              : "bg-[var(--nx-accent)]"
                            : "bg-[var(--nx-border)]"
                        }`}
                      />
                    ))}
                  </div>
                  <p className="mt-1.5 text-[0.6875rem] text-[var(--nx-text-muted)]">
                    Stage {stageIndex >= 0 ? stageIndex + 1 : 0} of {HAPPY_PATH.length} —{" "}
                    {order.items.length} item{order.items.length === 1 ? "" : "s"}
                  </p>
                </div>
              </article>
            );
          })}
        </div>
      )}
    </div>
  );
}
