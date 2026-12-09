import Link from "next/link";
import { mulMoney } from "@/lib/money";
import { prisma } from "@/lib/prisma";
import { employeeDisplayName } from "@/lib/employees/display-name";
import { formatDate, formatDateTime, formatMoney } from "@/lib/i18n/format";
import { getCopy } from "@/lib/i18n/copy";
import {
  approvalStageLabel,
  customerStatusLabel,
  orderStatusLabel,
  recordStatusLabel,
} from "@/lib/i18n/labels";
import { requirePermission } from "@/modules/auth/guards";
import { readOrderAuditHistory } from "@/lib/audit";
import { PageHeader } from "@/components/layout/PageHeader";
import { StatusBadge } from "@/components/ui/StatusBadge";
import { EmptyState } from "@/components/ui/EmptyState";
import { OrderTimeline } from "@/components/orders/OrderTimeline";
import { OrderNoteForm } from "@/components/orders/OrderNoteForm";
import { PaymentProof } from "@/components/orders/PaymentProof";
import { SubscriptionDesk } from "@/components/orders/SubscriptionDesk";
import { isPlanSku } from "@/lib/workflow/subscription-sale";
import { roleMaySeeActivationCode } from "@/lib/workflow/sale-access";
import { subscriptionStageOf } from "@/lib/services/subscription-handoff";
import { isStoredReceiptPointer } from "@/lib/receipts/store";
import {
  HAPPY_PATH,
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
  const viewer = await requirePermission("orders.view");
  const canViewActivation = roleMaySeeActivationCode(viewer.permissions);
  const { locale, t } = await getCopy();

  const { id } = await params;

  const order = await prisma.order.findUnique({
    where: { id },
    include: {
      customer: true,
      items: { include: { product: { select: { sku: true } } } },
      payments: { include: { transferAccount: true } },
      handoff: true,
      approvals: { include: { actor: { select: { name: true, role: true } } } },
      purchase: { include: { supplier: true } },
      inspections: true,
      codes: true,
      deliveries: true,
    },
  });

  if (!order) {
    return (
      <div>
        <PageHeader title={t("empty.orderMissing.title")} breadcrumbs={[{ label: t("nav.orders"), href: "/orders" }]} />
        <div className="nx-panel">
          <EmptyState
            title={t("empty.orderGone.title")}
            description={t("empty.orderMissing.description")}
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
  const receipts = await prisma.paymentReceipt.findMany({
    where: { orderId: order.id },
    orderBy: { uploadedAt: "desc" },
    select: {
      id: true,
      filename: true,
      contentType: true,
      sizeBytes: true,
      uploadedAt: true,
      storagePath: true,
    },
  });
  const status = order.status as OrderStatus;

  return (
    <div>
      <PageHeader
        title={order.reference}
        description={`${order.customer.name} · ${order.customer.email}`}
        breadcrumbs={[{ label: t("nav.orders"), href: "/orders" }, { label: order.reference }]}
        actions={
          <StatusBadge tone={orderTone(order.status)} dot>
            {orderStatusLabel(locale, status)}
          </StatusBadge>
        }
        meta={
          <dl className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <div className="nx-panel p-4">
              <dt className="nx-eyebrow">{t("common.total")}</dt>
              <dd className="mt-1.5 text-lg font-semibold tabular-nums text-[var(--nx-text)]">
                {formatMoney(locale, order.totalAmount, order.currency)}
              </dd>
            </div>
            <div className="nx-panel p-4">
              <dt className="nx-eyebrow">{t("common.expectedPayment")}</dt>
              <dd className="mt-1.5 text-lg font-semibold tabular-nums text-[var(--nx-text)]">
                {formatMoney(locale, order.expectedAmount ?? order.totalAmount, order.currency)}
              </dd>
            </div>
            <div className="nx-panel p-4">
              <dt className="nx-eyebrow">{t("common.paymentMethod")}</dt>
              <dd className="mt-1.5 text-sm text-[var(--nx-text)]">
                {order.payments[0]
                  ? order.payments[0].provider === "urpay"
                    ? t("store.pay.urpay")
                    : t("store.pay.alrajhi")
                  : "—"}
              </dd>
            </div>
            <div className="nx-panel p-4">
              <dt className="nx-eyebrow">{t("common.placed")}</dt>
              <dd className="mt-1.5 text-sm text-[var(--nx-text)]">
                {formatDateTime(locale, order.createdAt)}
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
              {t("orders.activity")}
            </h2>
            <div className="mt-4">
              <OrderTimeline status={order.status} audit={audit} />
            </div>
          </section>

          {/* Products */}
          <section className="nx-panel overflow-hidden">
            <div className="border-b border-[var(--nx-border)] px-4 py-3">
              <h2 className="text-[0.8125rem] font-semibold text-[var(--nx-text)]">{t("common.products")}</h2>
            </div>
            <ul className="divide-y divide-[var(--nx-border-subtle)]">
              {order.items.map((item) => (
                <li key={item.id} className="flex items-center justify-between gap-3 px-4 py-3">
                  <div className="min-w-0">
                    <p className="text-sm text-[var(--nx-text)]">{item.name}</p>
                    <p className="mt-0.5 text-xs text-[var(--nx-text-muted)]">
                      {t("orders.quantityLine", {
                        quantity: item.quantity,
                        price: formatMoney(locale, item.unitPrice, order.currency),
                      })}
                    </p>
                  </div>
                  <p className="shrink-0 text-sm tabular-nums text-[var(--nx-text)]">
                    {formatMoney(locale, mulMoney(item.unitPrice, item.quantity), order.currency)}
                  </p>
                </li>
              ))}
            </ul>
          </section>

          {order.items.some((item) => isPlanSku(item.product.sku)) ? (
            <SubscriptionDesk
              orderId={order.id}
              stage={subscriptionStageOf({
                status: order.status,
                payments: order.payments.map((payment) => ({
                  status: payment.status,
                  transferReference: payment.transferReference,
                  receipts,
                })),
                handoff: order.handoff,
              })}
              failureReason={order.payments[0]?.failureReason ?? null}
              transferReference={order.payments[0]?.transferReference ?? null}
              emailStatus={order.handoff?.emailStatus ?? null}
              canViewActivation={canViewActivation}
              canEditActivation={viewer.permissions.includes("orders.update")}
              canDeliver={viewer.permissions.includes("deliveries.authorize")}
              canReviewPayment={viewer.permissions.includes("payments.approve")}
              handoff={
                order.handoff
                  ? {
                      activationCode: canViewActivation ? order.handoff.activationCode : null,
                      activationMethod: order.handoff.activationMethod,
                      instructions: order.handoff.instructions,
                      startsAt: order.handoff.startsAt ? order.handoff.startsAt.toISOString().slice(0, 10) : "",
                      endsAt: order.handoff.endsAt ? order.handoff.endsAt.toISOString().slice(0, 10) : "",
                      notes: order.handoff.notes ?? "",
                      status: order.handoff.status,
                    }
                  : null
              }
            />
          ) : null}

          <PaymentProof
            orderId={order.id}
            locale={locale}
            receipts={receipts.map((receipt) => ({
              id: receipt.id,
              filename: receipt.filename,
              contentType: receipt.contentType,
              sizeBytes: receipt.sizeBytes,
              uploadedAt: receipt.uploadedAt.toISOString(),
              available: isStoredReceiptPointer(receipt.storagePath),
            }))}
          />

          {/* Internal notes */}
          <section className="nx-panel p-5">
            <h2 className="text-[0.8125rem] font-semibold text-[var(--nx-text)]">
              {t("common.internalNotes")}
            </h2>
            <p className="mt-1 text-xs text-[var(--nx-text-muted)]">
              {t("orders.notesPrivate")}
            </p>

            {order.internalNotes ? (
              <div className="mt-3 max-h-64 overflow-y-auto whitespace-pre-line rounded-[9px] border border-[var(--nx-border)] bg-[var(--nx-surface-inset)] p-3 text-[0.8125rem] leading-relaxed text-[var(--nx-text-secondary)]">
                {order.internalNotes}
              </div>
            ) : (
              <p className="mt-3 text-[0.8125rem] text-[var(--nx-text-subtle)]">
                {t("orders.noNotes")}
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
            <h2 className="text-[0.8125rem] font-semibold text-[var(--nx-text)]">{t("common.customer")}</h2>
            <dl className="mt-3 space-y-2.5 text-[0.8125rem]">
              <div className="flex justify-between gap-3">
                <dt className="text-[var(--nx-text-muted)]">{t("common.name")}</dt>
                <dd className="text-end text-[var(--nx-text)]">{order.customer.name}</dd>
              </div>
              <div className="flex justify-between gap-3">
                <dt className="text-[var(--nx-text-muted)]">{t("common.email")}</dt>
                <dd dir="ltr" className="text-end font-mono text-xs text-[var(--nx-text)]">
                  {order.customer.email}
                </dd>
              </div>
              <div className="flex justify-between gap-3">
                <dt className="text-[var(--nx-text-muted)]">{t("common.status")}</dt>
                <dd className="text-end text-[var(--nx-text)]">
                  {customerStatusLabel(locale, order.customer.status)}
                </dd>
              </div>
              <div className="flex justify-between gap-3">
                <dt className="text-[var(--nx-text-muted)]">{t("common.registered")}</dt>
                <dd className="text-end text-[var(--nx-text)]">
                  {formatDate(locale, order.customer.createdAt)}
                </dd>
              </div>
            </dl>
            <Link
              href={`/customers/${order.customerId}`}
              className="mt-3 inline-block text-xs text-[var(--nx-accent)] hover:underline"
            >
              {t("orders.viewCustomer")}
            </Link>
          </section>

          <section className="nx-panel p-4">
            <h2 className="text-[0.8125rem] font-semibold text-[var(--nx-text)]">{t("orders.payments")}</h2>
            {order.payments.length === 0 ? (
              <p className="mt-2 text-xs text-[var(--nx-text-subtle)]">{t("common.none")}</p>
            ) : (
              <ul className="mt-3 space-y-2.5 text-[0.8125rem]">
                {order.payments.map((payment) => (
                  <li key={payment.id} className="rounded-[9px] border border-[var(--nx-border)] bg-[var(--nx-surface-inset)] p-2.5">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[var(--nx-text)]">
                        {payment.provider === "urpay" ? t("store.pay.urpayShort") : t("store.pay.bank")}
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
                        {recordStatusLabel(locale, payment.status)}
                      </StatusBadge>
                    </div>
                    <p className="mt-1 text-xs tabular-nums text-[var(--nx-text-muted)]">
                      {formatMoney(locale, payment.amount, payment.currency)}
                      {payment.gatewayReference ? ` · ${payment.gatewayReference}` : ""}
                    </p>
                    {payment.verificationMethod && (
                      <p className="mt-0.5 text-[0.6875rem] text-[var(--nx-text-subtle)]">
                        {t("orders.via", { method: payment.verificationMethod })}
                      </p>
                    )}
                  </li>
                ))}
              </ul>
            )}
          </section>

          <section className="nx-panel p-4">
            <h2 className="text-[0.8125rem] font-semibold text-[var(--nx-text)]">
              {t("orders.gates")}
            </h2>
            {order.approvals.length === 0 ? (
              <p className="mt-2 text-xs text-[var(--nx-text-subtle)]">{t("common.none")}</p>
            ) : (
              <ul className="mt-3 space-y-2.5 text-[0.8125rem]">
                {order.approvals.map((approval) => (
                  <li key={approval.id}>
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[var(--nx-text)]">{approvalStageLabel(locale, approval.stage)}</span>
                      <StatusBadge
                        tone={
                          approval.status === "approved"
                            ? "success"
                            : approval.status === "rejected"
                              ? "error"
                              : "warning"
                        }
                      >
                        {recordStatusLabel(locale, approval.status)}
                      </StatusBadge>
                    </div>
                    {approval.actor && (
                      <p className="mt-0.5 text-xs text-[var(--nx-text-muted)]">
                        {employeeDisplayName(approval.actor.role, locale, approval.actor.name)}
                        {approval.decidedAt
                          ? ` · ${formatDateTime(locale, approval.decidedAt)}`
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
              <h2 className="text-[0.8125rem] font-semibold text-[var(--nx-text)]">{t("orders.purchase")}</h2>
              <dl className="mt-3 space-y-2 text-[0.8125rem]">
                <div className="flex justify-between gap-3">
                  <dt className="text-[var(--nx-text-muted)]">{t("common.supplier")}</dt>
                  <dd className="text-end text-[var(--nx-text)]">{order.purchase.supplier.name}</dd>
                </div>
                <div className="flex justify-between gap-3">
                  <dt className="text-[var(--nx-text-muted)]">{t("common.amount")}</dt>
                  <dd className="text-end tabular-nums text-[var(--nx-text)]">
                    {formatMoney(locale, order.purchase.amount, order.purchase.currency)}
                  </dd>
                </div>
                <div className="flex justify-between gap-3">
                  <dt className="text-[var(--nx-text-muted)]">{t("common.status")}</dt>
                  <dd className="text-end text-[var(--nx-text)]">
                    {recordStatusLabel(locale, order.purchase.status)}
                  </dd>
                </div>
              </dl>
            </section>
          )}

          <section className="nx-panel p-4">
            <h2 className="text-[0.8125rem] font-semibold text-[var(--nx-text)]">
              {t("orders.audit")}
            </h2>
            {audit.length === 0 ? (
              <p className="mt-2 text-xs text-[var(--nx-text-subtle)]">{t("common.noEntries")}</p>
            ) : (
              <ul className="nx-scroll mt-3 max-h-72 space-y-2.5 overflow-y-auto">
                {audit.map((entry) => (
                  <li key={entry.id} className="text-xs">
                    <p className="font-mono text-[var(--nx-accent)]">{entry.action}</p>
                    <p className="mt-0.5 text-[var(--nx-text-subtle)]">
                      {formatDateTime(locale, entry.createdAt)}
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
