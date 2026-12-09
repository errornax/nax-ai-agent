import Link from "next/link";
import { prisma } from "@/lib/prisma";
import { formatMoney } from "@/lib/i18n/format";
import { getCopy } from "@/lib/i18n/copy";
import { paymentStatusLabel } from "@/lib/i18n/labels";
import { requirePermission } from "@/modules/auth/guards";
import { PageHeader } from "@/components/layout/PageHeader";
import { StatusBadge } from "@/components/ui/StatusBadge";
import { EmptyState } from "@/components/ui/EmptyState";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/Table";
import { PaymentFilters } from "@/components/payments/PaymentFilters";
import { PAYMENT_STATUSES } from "@/lib/workflow/payment-verification";
import type { BadgeTone } from "@/components/ui/StatusBadge";

export const dynamic = "force-dynamic";

interface PaymentsPageProps {
  searchParams: Promise<{ q?: string; status?: string }>;
}

function paymentTone(status: string): BadgeTone {
  switch (status) {
    case "ADMIN_APPROVED":
    case "PAYMENT_VERIFIED":
      return "success";
    case "PAYMENT_MISMATCH":
    case "MANUAL_REVIEW_REQUIRED":
    case "REJECTED":
      return "error";
    case "AWAITING_ADMIN_APPROVAL":
      return "accent";
    case "UNDER_VERIFICATION":
      return "info";
    case "REFUNDED":
      return "warning";
    case "UNPAID":
    case "AWAITING_TRANSFER":
    case "RECEIPT_UPLOADED":
      return "neutral";
    default:
      return "neutral";
  }
}

export default async function PaymentsPage({ searchParams }: PaymentsPageProps) {
  await requirePermission("financial.view");
  const { locale, t } = await getCopy();

  const params = await searchParams;
  const query = params.q?.trim() ?? "";
  const status = params.status?.trim() ?? "";

  const payments = await prisma.payment.findMany({
    include: {
      order: { include: { customer: true } },
      receipts: { select: { id: true, filename: true, uploadedAt: true } },
    },
    where: {
      ...(status ? { status } : {}),
      ...(query
        ? {
            OR: [
              { order: { reference: { contains: query } } },
              { order: { customer: { email: { contains: query } } } },
              { order: { customer: { name: { contains: query } } } },
              { transferReference: { contains: query } },
              { gatewayReference: { contains: query } },
            ],
          }
        : {}),
    },
    orderBy: { createdAt: "desc" },
  });

  const awaitingApproval = payments.filter(
    (payment) => payment.status === "AWAITING_ADMIN_APPROVAL",
  ).length;

  return (
    <div>
      <PageHeader
        title={t("page.payments.title")}
        description={t("page.payments.subtitle")}
        breadcrumbs={[{ label: t("nav.payments") }]}
        actions={
          awaitingApproval > 0 ? (
            <StatusBadge tone="accent" dot>
              {awaitingApproval} awaiting approval
            </StatusBadge>
          ) : undefined
        }
      />

      <div className="mb-4">
        <PaymentFilters
          statuses={PAYMENT_STATUSES.map((value) => ({ value, label: paymentStatusLabel(locale, value) }))}
        />
      </div>

      <section className="nx-panel overflow-hidden">
        {payments.length === 0 ? (
          <EmptyState
            title={t("payments.none")}
            description={
              query || status ? t("payments.noneFilter") : t("payments.noneYet")
            }
          />
        ) : (
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>{t("common.order")}</TableHead>
                <TableHead>{t("common.customer")}</TableHead>
                <TableHead>{t("common.method")}</TableHead>
                <TableHead align="end">{t("common.amount")}</TableHead>
                <TableHead>{t("common.status")}</TableHead>
                <TableHead>{t("common.evidence")}</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {payments.map((payment) => (
                <TableRow key={payment.id}>
                  <TableCell>
                    <a
                      href={`/orders/${payment.orderId}`}
                      className="font-mono text-[0.8125rem] text-[var(--nx-accent)] transition hover:underline"
                    >
                      {payment.order.reference}
                    </a>
                    {payment.transferReference && (
                      <span className="mt-0.5 block font-mono text-[0.6875rem] text-[var(--nx-text-subtle)]">
                        {t("payments.transferRef", { reference: payment.transferReference })}
                      </span>
                    )}
                  </TableCell>
                  <TableCell secondary={payment.order.customer.email}>
                    {payment.order.customer.name}
                  </TableCell>
                  <TableCell className="text-[var(--nx-text-secondary)]">
                    {payment.provider === "urpay" ? t("store.pay.urpayShort") : t("store.pay.bank")}
                  </TableCell>
                  <TableCell align="end" className="tabular-nums">
                    {formatMoney(locale, payment.amount, payment.currency)}
                  </TableCell>
                  <TableCell>
                    <StatusBadge tone={paymentTone(payment.status)} dot>
                      {paymentStatusLabel(locale, payment.status)}
                    </StatusBadge>
                  </TableCell>
                  <TableCell>
                    {payment.receipts.length > 0 ? (
                      <Link
                        href={`/orders/${payment.orderId}`}
                        className="text-xs text-[var(--nx-accent)] hover:underline"
                      >
                        {t("payments.receipts", { count: payment.receipts.length })}
                      </Link>
                    ) : (
                      <span className="text-xs text-[var(--nx-text-subtle)]">—</span>
                    )}
                    {payment.gatewayReference && (
                      <span className="mt-0.5 block font-mono text-[0.6875rem] text-[var(--nx-text-subtle)]">
                        {payment.gatewayReference}
                      </span>
                    )}
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        )}
      </section>
    </div>
  );
}
