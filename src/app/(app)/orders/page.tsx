import { getCopy } from "@/lib/i18n/copy";
import { formatDate, formatMoney } from "@/lib/i18n/format";
import { orderStatusLabel } from "@/lib/i18n/labels";
import { ORDER_WORKFLOW_STAGES, orderBucket, orderWorkflowStage, type OrderBucket } from "@/lib/orders/presentation";
import { prisma } from "@/lib/prisma";
import { isFailureStatus } from "@/lib/workflow/order-state-machine";

import { requireSession } from "@/modules/auth/guards";

import { PageHeader } from "@/components/layout/PageHeader";
import { NewOrderGuide } from "@/components/orders/NewOrderGuide";
import { OrderFilters } from "@/components/orders/OrderFilters";
import { EmptyState } from "@/components/ui/EmptyState";
import { StatusBadge, type BadgeTone } from "@/components/ui/StatusBadge";

export const dynamic = "force-dynamic";

interface OrdersPageProps {
  searchParams: Promise<{ q?: string; status?: string; queue?: string }>;
}

const BUCKETS: Exclude<OrderBucket, "all">[] = ["customer", "attention", "active", "closed"];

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
  const requestedBucket = params.queue?.trim() ?? "all";
  const selectedBucket: OrderBucket =
    requestedBucket === "all" || BUCKETS.includes(requestedBucket as Exclude<OrderBucket, "all">)
      ? (requestedBucket as OrderBucket)
      : "all";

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

  const bucketCounts = {
    all: orders.length,
    customer: orders.filter((order) => orderBucket(order.status) === "customer").length,
    attention: orders.filter((order) => orderBucket(order.status) === "attention").length,
    active: orders.filter((order) => orderBucket(order.status) === "active").length,
    closed: orders.filter((order) => orderBucket(order.status) === "closed").length,
  };
  const visible = selectedBucket === "all"
    ? orders
    : orders.filter((order) => orderBucket(order.status) === selectedBucket);

  return (
    <div>
      <PageHeader
        title={t("orders.title")}
        description={t("page.orders.subtitle")}
        breadcrumbs={[{ label: t("nav.orders") }]}
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <span className="nexus-badge text-[var(--nx-text-muted)]">
              {t("orders.count", { count: visible.length })}
            </span>
            <NewOrderGuide
              buttonLabel={t("orders.newOrder")}
              title={t("orders.newOrder.title")}
              intro={t("orders.newOrder.intro")}
              closeLabel={t("action.close")}
              startLabel={t("orders.newOrder.start")}
              storefrontHref="/storefront"
              steps={[1, 2, 3, 4, 5].map((step) => ({
                title: t(`orders.newOrder.step${step}.title` as Parameters<typeof t>[0]),
                body: t(`orders.newOrder.step${step}.body` as Parameters<typeof t>[0]),
              }))}
            />
          </div>
        }
      />

      <nav aria-label={t("orders.queues")} className="mb-4 flex flex-wrap gap-2">
        {(["all", ...BUCKETS] as OrderBucket[]).map((bucket) => (
          <a
            key={bucket}
            href={bucket === "all" ? "/orders" : `/orders?queue=${bucket}`}
            aria-current={selectedBucket === bucket ? "page" : undefined}
            className={`inline-flex items-center gap-2 rounded-full border px-3 py-2 text-xs font-medium transition ${
              selectedBucket === bucket
                ? "border-[var(--nx-accent-border)] bg-[var(--nx-accent-muted)] text-[var(--nx-accent)]"
                : "border-[var(--nx-border)] text-[var(--nx-text-secondary)] hover:border-[var(--nx-border-strong)] hover:text-[var(--nx-text)]"
            }`}
          >
            {t(`orders.bucket.${bucket}` as Parameters<typeof t>[0])}
            <span className="rounded-full bg-[var(--nx-bg-subtle)] px-1.5 py-0.5 text-[0.625rem] tabular-nums text-[var(--nx-text-muted)]">
              {bucketCounts[bucket]}
            </span>
          </a>
        ))}
      </nav>

      <div className="mb-4">
        <OrderFilters initialQuery={query} bucket={selectedBucket} />
      </div>

      {visible.length === 0 ? (
        <div className="nx-panel">
          <EmptyState
            title={t("orders.empty.title")}
            description={query || status || selectedBucket !== "all" ? t("orders.notFound") : t("orders.empty.description")}
          />
        </div>
      ) : (
        <div className="space-y-3">
          {visible.map((order) => {
            const stageIndex = orderWorkflowStage(order.status);
            const failed = isFailureStatus(order.status);

            return (
              <article key={order.id} className="nx-panel p-4 transition-colors hover:border-[var(--nx-border-strong)] sm:p-5">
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
                    <p className="mt-1 text-[0.6875rem] text-[var(--nx-text-subtle)]">
                      {t("orders.created")}: {formatDate(locale, order.createdAt)}
                    </p>
                  </div>

                  <div className="flex items-center gap-3 text-end">
                    <div>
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
                    <a href={`/orders/${order.id}`} className="inline-flex h-9 items-center rounded-lg border border-[var(--nx-border)] px-3 text-xs font-medium text-[var(--nx-text-secondary)] transition hover:border-[var(--nx-accent-border)] hover:text-[var(--nx-accent)]">
                      {t("orders.open")}
                      <span className="ms-1" aria-hidden>↗</span>
                    </a>
                  </div>
                </div>

                <div className="mt-5 border-t border-[var(--nx-border-subtle)] pt-4">
                  {failed && (
                    <p className="mb-3 text-xs font-medium text-[var(--nx-error)]">
                      {t("orders.exceptionState", { status: orderStatusLabel(locale, order.status) })}
                    </p>
                  )}
                  <ol className="grid grid-cols-5 gap-1.5" aria-label={t("orders.workflow")}>
                    {ORDER_WORKFLOW_STAGES.map((stage, index) => {
                      const stageState = index < stageIndex ? "done" : index === stageIndex ? (failed ? "failed" : "current") : "future";
                      return (
                        <li key={stage.key} className="min-w-0">
                          <span className={`mb-2 block h-1 rounded-full ${
                            stageState === "done" ? "bg-[var(--nx-success)]" :
                            stageState === "current" ? "bg-[var(--nx-accent)]" :
                            stageState === "failed" ? "bg-[var(--nx-error)]" : "bg-[var(--nx-border)]"
                          }`} />
                          <span className={`block truncate text-[0.625rem] leading-4 sm:text-[0.6875rem] ${
                            stageState === "current" ? "font-semibold text-[var(--nx-accent)]" :
                            stageState === "failed" ? "font-semibold text-[var(--nx-error)]" :
                            stageState === "done" ? "text-[var(--nx-text-secondary)]" : "text-[var(--nx-text-subtle)]"
                          }`}>
                            {t(`orders.stage.${stage.key}` as Parameters<typeof t>[0])}
                          </span>
                        </li>
                      );
                    })}
                  </ol>
                  <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
                    <p className="text-xs text-[var(--nx-text-secondary)]">
                      <span className="text-[var(--nx-text-muted)]">{t("orders.currentStatus")}: </span>
                      {orderStatusLabel(locale, order.status)}
                    </p>
                    <p className="text-[0.6875rem] text-[var(--nx-text-subtle)]">
                      {t("orders.itemCount", { count: order.items.length })}
                    </p>
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      )}
    </div>
  );
}
