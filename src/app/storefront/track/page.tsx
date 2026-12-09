import { moneyString, mulMoney } from "@/lib/money";
import { prisma } from "@/lib/prisma";
import { formatDateTime, formatMoney } from "@/lib/i18n/format";
import { getCopy } from "@/lib/i18n/copy";
import { presentProductTitle } from "@/lib/i18n/storefront-copy";
import { customerStageText, paymentStatusLabel } from "@/lib/i18n/labels";
import { customerStageFor } from "@/lib/workflow/customer-progress";
import { isPlanSku, saleStageDescription, saleStageLabel } from "@/lib/workflow/subscription-sale";
import { customerAccessGranted, customerMaySeeActivation } from "@/lib/workflow/sale-access";
import { subscriptionStageOf } from "@/lib/services/subscription-handoff";
import { getPaymentInstructions } from "@/modules/payments/instructions";
import { OrderStatusTimeline } from "@/components/storefront/OrderStatusTimeline";
import { TrackOrderForm } from "@/components/storefront/TrackOrderForm";
import { PaymentReportForm } from "@/components/storefront/PaymentReportForm";
import { PaymentInstructionsPanel } from "@/components/storefront/PaymentInstructionsPanel";

export const dynamic = "force-dynamic";

interface TrackPageProps {
  searchParams: Promise<{ ref?: string; code?: string }>;
}

function providerLabel(
  provider: string,
  t: (key: "store.pay.urpay" | "store.pay.alrajhi" | "store.pay.transfer") => string,
): string {
  if (provider === "urpay") return t("store.pay.urpay");
  if (provider === "bank_transfer") return t("store.pay.transfer");
  return t("store.pay.alrajhi");
}

export default async function TrackOrderPage({ searchParams }: TrackPageProps) {
  const { locale, t } = await getCopy();
  const { ref, code } = await searchParams;

  const order =
    ref && code
      ? await prisma.order.findUnique({
          where: { reference: ref },
          include: {
            items: { include: { product: { select: { sku: true } } } },
            payments: { include: { transferAccount: true, receipts: { select: { id: true } } } },
            tracking: { select: { accessCode: true } },
            handoff: true,
          },
        })
      : null;

  const granted = Boolean(order && code && customerAccessGranted(order.tracking?.accessCode, code));
  const visible = granted && order ? order : null;
  const planOrder = visible?.items.some((item) => isPlanSku(item.product.sku)) ?? false;
  const stage = visible && planOrder ? subscriptionStageOf(visible) : null;
  const payment = visible?.payments[0];
  const needsPayment =
    stage === "PENDING_PAYMENT" ||
    stage === "PAYMENT_REJECTED" ||
    (!stage &&
      (visible?.status === "AWAITING_CUSTOMER_PAYMENT" || visible?.status === "PAYMENT_FAILED"));
  const canSeeActivation = customerMaySeeActivation({
    accessGranted: granted,
    handoffStatus: visible?.handoff?.status ?? null,
  });
  const instructions = needsPayment ? await getPaymentInstructions() : null;

  return (
    <div className="mx-auto max-w-2xl px-4 py-10 sm:px-6">
      <h1 className="text-2xl font-semibold tracking-tight text-[var(--nx-text)]">{t("store.track.title")}</h1>
      <p className="mt-1.5 text-sm text-[var(--nx-text-muted)]">{t("store.track.subtitle")}</p>

      <div className="mt-6">
        <TrackOrderForm defaultReference={ref ?? ""} defaultCode={code ?? ""} />
      </div>

      {ref && code && !visible && (
        <div className="nx-panel mt-4 p-5">
          <p className="text-sm font-medium text-[var(--nx-text)]">{t("store.track.notFound")}</p>
          <p className="mt-1.5 text-[0.8125rem] leading-relaxed text-[var(--nx-text-muted)]">
            {t("store.track.notFoundHint")}
          </p>
        </div>
      )}

      {visible && code && (
        <div className="mt-4 space-y-4">
          <section className="nx-panel overflow-hidden">
            <div className="border-b border-[var(--nx-border)] px-5 py-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 className="font-mono text-sm font-semibold text-[var(--nx-accent)]">{visible.reference}</h2>
                <span className="nexus-badge text-[var(--nx-text-muted)]">
                  {stage
                    ? saleStageLabel(locale, stage)
                    : customerStageText(locale, customerStageFor(visible.status))}
                </span>
              </div>
              <p className="mt-1 text-xs text-[var(--nx-text-muted)]">
                {t("store.track.placed", { when: formatDateTime(locale, visible.createdAt) })}
              </p>
            </div>

            <ul className="divide-y divide-[var(--nx-border-subtle)]">
              {visible.items.map((item) => (
                <li key={item.id} className="flex items-center justify-between gap-3 px-5 py-3">
                  <span className="min-w-0 text-sm text-[var(--nx-text-secondary)]">
                    {presentProductTitle(locale, item.name)}
                    <span className="ms-2 text-xs text-[var(--nx-text-subtle)]">× {item.quantity}</span>
                  </span>
                  <span className="shrink-0 text-sm tabular-nums text-[var(--nx-text)]">
                    {formatMoney(locale, mulMoney(item.unitPrice, item.quantity), visible.currency)}
                  </span>
                </li>
              ))}
            </ul>

            <div className="flex items-center justify-between border-t border-[var(--nx-border)] px-5 py-3">
              <span className="text-sm font-medium text-[var(--nx-text)]">{t("common.total")}</span>
              <span className="text-sm font-semibold tabular-nums text-[var(--nx-text)]">
                {formatMoney(locale, visible.totalAmount, visible.currency)}
              </span>
            </div>
          </section>

          <section className="nx-panel p-5">
            <h2 className="text-sm font-semibold text-[var(--nx-text)]">{t("common.progress")}</h2>
            {stage ? (
              <div className="mt-3">
                <p className="text-sm font-medium text-[var(--nx-text)]">{saleStageLabel(locale, stage)}</p>
                <p className="mt-1 text-sm leading-relaxed text-[var(--nx-text-muted)]">
                  {saleStageDescription(locale, stage)}
                </p>
                {stage === "PAYMENT_REJECTED" && payment?.failureReason ? (
                  <p className="mt-2 text-sm text-[var(--nx-warning)]">{payment.failureReason}</p>
                ) : null}
              </div>
            ) : (
              <div className="mt-4">
                <OrderStatusTimeline status={visible.status} />
              </div>
            )}
          </section>

          {visible.payments.length > 0 && (
            <section className="nx-panel p-5">
              <h2 className="text-sm font-semibold text-[var(--nx-text)]">{t("common.payment")}</h2>
              <dl className="mt-3 space-y-2 text-sm">
                {visible.payments.map((row) => (
                  <div key={row.id} className="flex justify-between gap-3">
                    <dt className="text-[var(--nx-text-muted)]">{providerLabel(row.provider, t)}</dt>
                    <dd className="text-[var(--nx-text)]">{paymentStatusLabel(locale, row.status)}</dd>
                  </div>
                ))}
              </dl>
            </section>
          )}

          {needsPayment && payment?.transferAccount ? (
            <section className="nx-panel p-5">
              <h2 className="text-sm font-semibold text-[var(--nx-text)]">{t("store.pay.instructions")}</h2>
              <p className="mt-1 text-sm text-[var(--nx-text)]">
                {formatMoney(locale, visible.totalAmount, visible.currency)}
              </p>
              <dl className="mt-3 space-y-2 text-sm">
                <div className="flex justify-between gap-3">
                  <dt className="text-[var(--nx-text-muted)]">{payment.transferAccount.name}</dt>
                  <dd>{payment.transferAccount.bankName}</dd>
                </div>
                <div className="flex justify-between gap-3">
                  <dt className="text-[var(--nx-text-muted)]">{t("common.name")}</dt>
                  <dd>{payment.transferAccount.accountHolder}</dd>
                </div>
                <div className="flex justify-between gap-3">
                  <dt className="text-[var(--nx-text-muted)]">IBAN</dt>
                  <dd className="font-mono">{payment.transferAccount.iban}</dd>
                </div>
              </dl>
              {payment.transferAccount.instructions ? (
                <p className="mt-3 text-sm leading-relaxed text-[var(--nx-text-secondary)]">
                  {payment.transferAccount.instructions}
                </p>
              ) : null}
            </section>
          ) : null}

          {needsPayment && !payment?.transferAccount && instructions ? (
            <PaymentInstructionsPanel
              instructions={instructions}
              amount={moneyString(visible.totalAmount)}
              currency={visible.currency}
              reference={visible.reference}
              paymentMethod={payment?.provider ?? null}
            />
          ) : null}

          {needsPayment ? (
            <PaymentReportForm
              orderId={visible.id}
              amount={moneyString(visible.totalAmount)}
              currency={visible.currency}
              accessCode={code}
              lockedProvider={planOrder ? "bank_transfer" : undefined}
            />
          ) : null}

          {canSeeActivation && visible.handoff ? (
            <section className="nx-panel p-5">
              <h2 className="text-sm font-semibold text-[var(--nx-text)]">{t("sale.customer.activation")}</h2>
              <p className="mt-2 font-mono text-sm text-[var(--nx-text)]">{visible.handoff.activationCode}</p>
              <p className="mt-3 text-sm text-[var(--nx-text-secondary)]">{visible.handoff.activationMethod}</p>
              <p className="mt-2 whitespace-pre-wrap text-sm leading-relaxed text-[var(--nx-text)]">
                {visible.handoff.instructions}
              </p>
            </section>
          ) : null}
        </div>
      )}
    </div>
  );
}
