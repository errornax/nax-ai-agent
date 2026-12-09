import { prisma } from "@/lib/prisma";
import { moneyString, mulMoney } from "@/lib/money";
import { formatMoney } from "@/lib/i18n/format";
import { getCopy } from "@/lib/i18n/copy";
import { presentProductTitle } from "@/lib/i18n/storefront-copy";
import { getPaymentInstructions } from "@/modules/payments/instructions";
import { PaymentInstructionsPanel } from "@/components/storefront/PaymentInstructionsPanel";
import { OrderStatusTimeline } from "@/components/storefront/OrderStatusTimeline";
import { PaymentReportForm } from "@/components/storefront/PaymentReportForm";
import { TrackOrderForm } from "@/components/storefront/TrackOrderForm";
import { isPlanSku, saleStageDescription, saleStageLabel } from "@/lib/workflow/subscription-sale";
import { customerAccessGranted, customerMaySeeActivation } from "@/lib/workflow/sale-access";
import { subscriptionStageOf } from "@/lib/services/subscription-handoff";

export const dynamic = "force-dynamic";

interface ConfirmationPageProps {
  searchParams: Promise<{ ref?: string; code?: string }>;
}

export default async function ConfirmationPage({ searchParams }: ConfirmationPageProps) {
  const { locale, t } = await getCopy();
  const { ref, code } = await searchParams;

  const order = ref
    ? await prisma.order.findUnique({
        where: { reference: ref },
        include: {
          customer: true,
          items: { include: { product: { select: { sku: true } } } },
          payments: { include: { receipts: true, transferAccount: true } },
          storefrontItems: true,
          handoff: true,
          tracking: { select: { accessCode: true } },
        },
      })
    : null;

  const granted = customerAccessGranted(order?.tracking?.accessCode, code);
  if (!order || !granted || !code) {
    return (
      <div className="mx-auto max-w-2xl px-4 py-16 sm:px-6">
        <div className="nx-panel px-6 py-8 text-center">
          <p className="text-sm font-medium text-[var(--nx-text)]">{t("store.confirm.needCode")}</p>
          <p className="mx-auto mt-1.5 max-w-sm text-[0.8125rem] leading-relaxed text-[var(--nx-text-muted)]">
            {t("store.confirm.needCodeHint")}
          </p>
        </div>
        <div className="mt-4">
          <TrackOrderForm
            action="/storefront/confirmation"
            defaultReference={ref ?? ""}
            defaultCode=""
          />
        </div>
      </div>
    );
  }

  const instructions = await getPaymentInstructions();
  const payment = order.payments[0];
  const planOrder = order.items.some((item) => isPlanSku(item.product.sku));
  const stage = planOrder ? subscriptionStageOf(order) : null;
  const canSeeActivation = customerMaySeeActivation({
    accessGranted: true,
    handoffStatus: order.handoff?.status ?? null,
  });

  return (
    <div className="mx-auto max-w-3xl px-4 py-10 sm:px-6">
      <div className="nx-panel overflow-hidden">
        <div className="border-b border-[var(--nx-border)] bg-[var(--nx-success-muted)] px-5 py-5">
          <div className="flex items-start gap-3">
            <span className="mt-0.5 grid h-9 w-9 shrink-0 place-items-center rounded-full bg-[var(--nx-success)] text-white">
              <svg width="17" height="17" viewBox="0 0 16 16" fill="none" aria-hidden>
                <path
                  d="m3.5 8.5 3 3 6-6.5"
                  stroke="currentColor"
                  strokeWidth="1.8"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
              </svg>
            </span>
            <div>
              <h1 className="text-lg font-semibold tracking-tight text-[var(--nx-text)]">
                {t("store.confirm.received")}
              </h1>
              <p className="mt-1 text-sm text-[var(--nx-text-secondary)]">
                {t("store.confirm.thanksNamed", { name: order.customer.name })}
              </p>
            </div>
          </div>
        </div>

        <dl className="grid gap-px bg-[var(--nx-border-subtle)] sm:grid-cols-3">
          <div className="bg-[var(--nx-surface)] px-5 py-4">
            <dt className="nx-eyebrow">{t("common.orderNumber")}</dt>
            <dd className="mt-1 font-mono text-sm font-semibold text-[var(--nx-accent)]">
              {order.reference}
            </dd>
          </div>
          <div className="bg-[var(--nx-surface)] px-5 py-4">
            <dt className="nx-eyebrow">{t("common.trackingReference")}</dt>
            <dd className="mt-1 font-mono text-sm font-semibold text-[var(--nx-text)]">{code}</dd>
          </div>
          <div className="bg-[var(--nx-surface)] px-5 py-4">
            <dt className="nx-eyebrow">{t("common.total")}</dt>
            <dd className="mt-1 text-sm font-semibold tabular-nums text-[var(--nx-text)]">
              {formatMoney(locale, order.totalAmount, order.currency)}
            </dd>
          </div>
        </dl>
      </div>

      <section className="nx-panel mt-4 p-5">
        <h2 className="text-sm font-semibold text-[var(--nx-text)]">{t("store.confirm.status")}</h2>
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
          <>
            <p className="mt-1 text-xs text-[var(--nx-text-muted)]">{t("store.confirm.awaiting")}</p>
            <div className="mt-4">
              <OrderStatusTimeline status={order.status} />
            </div>
          </>
        )}
      </section>

      <section className="nx-panel mt-4 overflow-hidden">
        <div className="border-b border-[var(--nx-border)] px-5 py-3">
          <h2 className="text-sm font-semibold text-[var(--nx-text)]">{t("store.confirm.items")}</h2>
        </div>
        <ul className="divide-y divide-[var(--nx-border-subtle)]">
          {order.items.map((item) => (
            <li key={item.id} className="flex items-center justify-between gap-3 px-5 py-3">
              <span className="min-w-0 text-sm text-[var(--nx-text-secondary)]">
                {presentProductTitle(locale, item.name)}
                <span className="ms-2 text-xs text-[var(--nx-text-subtle)]">× {item.quantity}</span>
              </span>
              <span className="shrink-0 text-sm tabular-nums text-[var(--nx-text)]">
                {formatMoney(locale, mulMoney(item.unitPrice, item.quantity), order.currency)}
              </span>
            </li>
          ))}
        </ul>
      </section>

      {payment?.transferAccount ? (
        <section className="nx-panel mt-4 p-5">
          <h2 className="text-sm font-semibold text-[var(--nx-text)]">{t("store.pay.instructions")}</h2>
          <p className="mt-1 text-sm text-[var(--nx-text)]">
            {formatMoney(locale, order.totalAmount, order.currency)}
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
      ) : (
        <PaymentInstructionsPanel
          instructions={instructions}
          amount={moneyString(order.totalAmount)}
          currency={order.currency}
          reference={order.reference}
          paymentMethod={payment?.provider ?? null}
        />
      )}

      {payment?.receipts && payment.receipts.length > 0 ? (
        <section className="nx-panel mt-4 p-5">
          <h2 className="text-sm font-semibold text-[var(--nx-text)]">{t("sale.receipt")}</h2>
          <ul className="mt-3 space-y-2">
            {payment.receipts.map((receipt) => (
              <li key={receipt.id}>
                <a
                  className="text-sm text-[var(--nx-accent)] underline"
                  href={`/api/storefront/orders/${order.id}/receipts/${receipt.id}?code=${encodeURIComponent(code)}`}
                >
                  {receipt.filename}
                </a>
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      {(order.status === "AWAITING_CUSTOMER_PAYMENT" || order.status === "PAYMENT_FAILED") && (
        <PaymentReportForm
          orderId={order.id}
          amount={moneyString(order.totalAmount)}
          currency={order.currency}
          accessCode={code}
          lockedProvider={planOrder ? "bank_transfer" : undefined}
        />
      )}

      {canSeeActivation && order.handoff ? (
        <section className="nx-panel mt-4 p-5">
          <h2 className="text-sm font-semibold text-[var(--nx-text)]">{t("sale.customer.activation")}</h2>
          <p className="mt-2 font-mono text-sm text-[var(--nx-text)]">{order.handoff.activationCode}</p>
          <p className="mt-3 text-sm text-[var(--nx-text-secondary)]">{order.handoff.activationMethod}</p>
          <p className="mt-2 whitespace-pre-wrap text-sm leading-relaxed text-[var(--nx-text)]">
            {order.handoff.instructions}
          </p>
        </section>
      ) : null}

      <p className="mt-6 text-center text-xs text-[var(--nx-text-muted)]">{t("store.confirm.keep")}</p>
    </div>
  );
}
