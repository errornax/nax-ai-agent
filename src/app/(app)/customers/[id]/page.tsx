import Link from "next/link";
import { sumMoney } from "@/lib/money";
import { prisma } from "@/lib/prisma";
import { formatDate, formatMoney } from "@/lib/i18n/format";
import { getCopy } from "@/lib/i18n/copy";
import { customerStatusLabel, orderStatusLabel } from "@/lib/i18n/labels";
import { requireSession } from "@/modules/auth/guards";
import { PageHeader } from "@/components/layout/PageHeader";
import { StatusBadge } from "@/components/ui/StatusBadge";
import { EmptyState } from "@/components/ui/EmptyState";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/Table";
import { HAPPY_PATH, type OrderStatus } from "@/lib/workflow/order-state-machine";
import type { BadgeTone } from "@/components/ui/StatusBadge";

export const dynamic = "force-dynamic";

function orderTone(status: string): BadgeTone {
  if (status === "CANCELLED" || status === "PAYMENT_FAILED" || status === "PURCHASE_FAILED" || status === "DELIVERY_FAILED") {
    return "error";
  }
  if (status === "PAYMENT_MISMATCH" || status === "PRICE_CHANGED" || status === "REFUND_PENDING") {
    return "warning";
  }
  if (status === "COMPLETED" || status === "DELIVERED") return "success";
  if (status.startsWith("AWAITING_")) return "accent";
  if (status.endsWith("_APPROVED") || status === "DELIVERY_AUTHORIZED") return "accent";
  return "neutral";
}

export default async function CustomerDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  await requireSession();
  const { locale, t } = await getCopy();

  const { id } = await params;

  const customer = await prisma.customer.findUnique({
    where: { id },
    include: {
      orders: {
        include: { items: true },
        orderBy: { createdAt: "desc" },
      },
    },
  });

  if (!customer) {
    return (
      <div>
        <PageHeader title={t("empty.customerMissing.title")} breadcrumbs={[{ label: t("nav.customers"), href: "/customers" }]} />
        <div className="nx-panel">
          <EmptyState
            title={t("empty.customerGone.title")}
            description={t("empty.customerMissing.description")}
            action={
              <Link href="/customers" className="text-sm text-[var(--nx-accent)] hover:underline">
                Back to customers
              </Link>
            }
          />
        </div>
      </div>
    );
  }

  const paidStatuses: readonly OrderStatus[] = HAPPY_PATH.filter(
    (status) => status !== "NEW_ORDER",
  );
  const totalSpending = sumMoney(
    customer.orders
      .filter((order) => paidStatuses.includes(order.status as OrderStatus))
      .map((order) => order.totalAmount),
  );

  return (
    <div>
      <PageHeader
        title={customer.name}
        description={customer.email}
        breadcrumbs={[{ label: t("nav.customers"), href: "/customers" }, { label: customer.name }]}
        actions={
          <StatusBadge tone={customer.status === "active" ? "success" : "neutral"} dot>
            {customerStatusLabel(locale, customer.status)}
          </StatusBadge>
        }
        meta={
          <dl className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <div className="nx-panel p-4">
              <dt className="nx-eyebrow">{t("common.totalSpending")}</dt>
              <dd className="mt-1.5 text-lg font-semibold tabular-nums text-[var(--nx-text)]">
                {formatMoney(locale, totalSpending, customer.orders[0]?.currency ?? "SAR")}
              </dd>
            </div>
            <div className="nx-panel p-4">
              <dt className="nx-eyebrow">{t("common.orders")}</dt>
              <dd className="mt-1.5 text-lg font-semibold tabular-nums text-[var(--nx-text)]">
                {customer.orders.length}
              </dd>
            </div>
            <div className="nx-panel p-4">
              <dt className="nx-eyebrow">{t("common.registered")}</dt>
              <dd className="mt-1.5 text-sm text-[var(--nx-text)]">
                {formatDate(locale, customer.createdAt)}
              </dd>
            </div>
            <div className="nx-panel p-4">
              <dt className="nx-eyebrow">{t("common.phone")}</dt>
              <dd className="mt-1.5 text-sm text-[var(--nx-text)]">{customer.phone ?? "—"}</dd>
            </div>
          </dl>
        }
      />

      <section className="nx-panel overflow-hidden">
        <div className="border-b border-[var(--nx-border)] px-4 py-3">
          <h2 className="text-[0.8125rem] font-semibold text-[var(--nx-text)]">{t("common.orderHistory")}</h2>
        </div>

        {customer.orders.length === 0 ? (
          <EmptyState
            title={t("empty.noOrders.title")}
            description={t("empty.customerOrders")}
          />
        ) : (
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>{t("common.order")}</TableHead>
                <TableHead>{t("common.status")}</TableHead>
                <TableHead>{t("common.items")}</TableHead>
                <TableHead align="end">{t("common.total")}</TableHead>
                <TableHead align="end">{t("common.placed")}</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {customer.orders.map((order) => (
                <TableRow key={order.id}>
                  <TableCell>
                    <a
                      href={`/orders/${order.id}`}
                      className="font-mono text-[0.8125rem] text-[var(--nx-accent)] transition hover:underline"
                    >
                      {order.reference}
                    </a>
                  </TableCell>
                  <TableCell>
                    <StatusBadge tone={orderTone(order.status)}>
                      {orderStatusLabel(locale, order.status)}
                    </StatusBadge>
                  </TableCell>
                  <TableCell>
                    <span className="text-xs text-[var(--nx-text-muted)]">
                      {order.items.map((item) => `${item.name} ×${item.quantity}`).join(", ")}
                    </span>
                  </TableCell>
                  <TableCell align="end" className="tabular-nums">
                    {formatMoney(locale, order.totalAmount, order.currency)}
                  </TableCell>
                  <TableCell align="end" className="whitespace-nowrap text-[var(--nx-text-muted)]">
                    {formatDate(locale, order.createdAt)}
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        )}
      </section>

      {customer.notes && (
        <section className="nx-panel mt-4 p-4">
          <h2 className="text-[0.8125rem] font-semibold text-[var(--nx-text)]">{t("common.internalNotes")}</h2>
          <p className="mt-2 whitespace-pre-line text-[0.8125rem] leading-relaxed text-[var(--nx-text-secondary)]">
            {customer.notes}
          </p>
        </section>
      )}
    </div>
  );
}
