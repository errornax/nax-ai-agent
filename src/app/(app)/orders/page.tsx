import { prisma } from "@/lib/prisma";
import { formatMoney } from "@/lib/i18n/format";
import { getCopy } from "@/lib/i18n/copy";
import { orderStatusLabel } from "@/lib/i18n/labels";
import { requireSession } from "@/modules/auth/guards";
import { PageHeader } from "@/components/layout/PageHeader";
import { StatusBadge } from "@/components/ui/StatusBadge";
import { EmptyState } from "@/components/ui/EmptyState";
import { OrderFilters } from "@/components/orders/OrderFilters";
import { subscriptionStageOf } from "@/lib/services/subscription-handoff";
import { isPlanSku, type SaleStage } from "@/lib/workflow/subscription-sale";
import {
  HAPPY_PATH,
  isFailureStatus,
  type OrderStatus,
} from "@/lib/workflow/order-state-machine";
import type { BadgeTone } from "@/components/ui/StatusBadge";

export const dynamic = "force-dynamic";

interface OrdersPageProps {
  searchParams: Promise<{ q?: string; status?: string; queue?: string }>;
}

const QUEUE_STAGES: Record<string, SaleStage[]> = {
  pending: ["PENDING_PAYMENT"],
  receipt: ["RECEIPT_UPLOADED"],
  review: ["PAYMENT_UNDER_REVIEW"],
  rejected: ["PAYMENT_REJECTED"],
  paid: ["PAYMENT_CONFIRMED", "ACTIVATION_PREPARATION", "READY_FOR_DELIVERY"],
  delivered: ["DELIVERED", "DELIVERY_FAILED"],
};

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
  const { locale, t } = await getCopy();

  const params = await searchParams;
  const query = params.q?.trim() ?? "";
  const status = params.status?.trim() ?? "";
  const queue = params.queue?.trim() ?? "";

  const orders = await prisma.order.findMany({
    include: {
      customer: true,
      items: { include: { product: { select: { sku: true } } } },
      payments: { orderBy: { createdAt: "desc" }, take: 1, include: { receipts: { select: { id: true } } } },
      handoff: { select: { status: true, emailStatus: true } },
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

  const visible = orders.filter((order) => {
    const stages = QUEUE_STAGES[queue];
    if (!stages) return true;
    if (!order.items.some((item) => isPlanSku(item.product.sku))) return false;
    const stage = subscriptionStageOf(order);
    return stages.includes(stage);
  });

  return (
    <div>
      <PageHeader
        title={t("orders.title")}
        description={t("page.orders.subtitle")}
        breadcrumbs={[{ label: t("nav.orders") }]}
        actions={
          <span className="nexus-badge text-[var(--nx-text-muted)]">
            {visible.length} order{visible.length === 1 ? "" : "s"}
          </span>
        }
      />

      <nav className="mb-4 flex flex-wrap gap-2 text-sm">
        {(
          [
            ["", "sale.queue.all"],
            ["pending", "sale.queue.pending"],
            ["receipt", "sale.queue.receipt"],
            ["review", "sale.queue.review"],
            ["rejected", "sale.queue.rejected"],
            ["paid", "sale.queue.paid"],
            ["delivered", "sale.queue.delivered"],
          ] as const
        ).map(([value, key]) => (
          <a
            key={key}
            href={value ? `/orders?queue=${value}` : "/orders"}
            className="rounded-full border border-[var(--nx-border)] px-3 py-1 text-[var(--nx-text-secondary)] hover:text-[var(--nx-text)]"
          >
            {t(key)}
          </a>
        ))}
      </nav>

      <div className="mb-4">
        <OrderFilters statuses={HAPPY_PATH.map((s) => ({ value: s, label: orderStatusLabel(locale, s) }))} />
      </div>

      {visible.length === 0 ? (
        <div className="nx-panel">
          <EmptyState
            title={t("orders.empty.title")}
            description={query || status ? t("orders.notFound") : t("orders.empty.description")}
          />
        </div>
      ) : (
        <div className="space-y-3">
          {visible.map((order) => {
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
                        {orderStatusLabel(locale, order.status)}
                      </StatusBadge>
                    </div>
                    <p className="mt-1 text-xs text-[var(--nx-text-muted)]">
                      {order.customer.name} · {order.customer.email}
                    </p>
                  </div>

                  <div className="text-end">
                    <p className="text-sm font-semibold tabular-nums text-[var(--nx-text)]">
                      {formatMoney(locale, order.totalAmount, order.currency)}
                    </p>
                    <p className="mt-0.5 text-xs text-[var(--nx-text-subtle)]">
                      {order.payments[0]
                        ? order.payments[0].provider === "urpay"
                          ? t("store.pay.urpay")
                          : t("store.pay.alrajhi")
                        : t("common.none")}
                    </p>
                  </div>
                </div>

                {/* Progress */}
                <div className="mt-4">
                  <div className="flex gap-1">
                    {HAPPY_PATH.map((step, index) => (
                      <span
                        key={step}
                        title={orderStatusLabel(locale, step)}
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
