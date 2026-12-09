import type { MoneyLike } from "@/lib/money";
import type { PaymentInstructions } from "@/modules/payments/instructions";
import { formatMoney } from "@/lib/i18n/format";
import { getCopy } from "@/lib/i18n/copy";

/**
 * Displays the administrator-configured transfer instructions.
 *
 * When they have not been configured the panel says so explicitly. No bank
 * details are ever substituted with placeholders.
 */
export async function PaymentInstructionsPanel({
  instructions,
  amount,
  currency,
  reference,
  paymentMethod,
}: {
  instructions: PaymentInstructions;
  amount: MoneyLike;
  currency: string;
  reference: string;
  paymentMethod: string | null;
}) {
  const { locale, t } = await getCopy();
  const methodLabel =
    paymentMethod === "urpay"
      ? t("store.pay.urpay")
      : paymentMethod === "al_rajhi"
        ? t("store.pay.alrajhi")
        : t("store.pay.bank");

  if (!instructions.configured) {
    return (
      <section className="nx-panel mt-4 p-5">
        <h2 className="text-sm font-semibold text-[var(--nx-text)]">{t("store.pay.instructions")}</h2>
        <div className="mt-3 rounded-[10px] border border-[var(--nx-warning-border)] bg-[var(--nx-warning-muted)] px-3.5 py-3 text-[0.8125rem] leading-relaxed text-[var(--nx-warning)]">
          {t("store.pay.unconfiguredBody", {
            contact: instructions.supportContact ?? t("store.pay.yourEmail"),
          })}
        </div>
        <dl className="mt-4 space-y-2 text-sm">
          <div className="flex justify-between gap-3">
            <dt className="text-[var(--nx-text-muted)]">{t("store.pay.amount")}</dt>
            <dd className="tabular-nums text-[var(--nx-text)]">
              {formatMoney(locale, amount, currency)}
            </dd>
          </div>
          <div className="flex justify-between gap-3">
            <dt className="text-[var(--nx-text-muted)]">{t("common.method")}</dt>
            <dd className="text-[var(--nx-text)]">{methodLabel}</dd>
          </div>
        </dl>
      </section>
    );
  }

  return (
    <section className="nx-panel mt-4 overflow-hidden">
      <div className="border-b border-[var(--nx-border)] px-5 py-3">
        <h2 className="text-sm font-semibold text-[var(--nx-text)]">{t("store.pay.instructions")}</h2>
        <p className="mt-0.5 text-xs text-[var(--nx-text-muted)]">
          {t("store.pay.transferLine", {
            amount: formatMoney(locale, amount, currency),
            method: methodLabel,
          })}
        </p>
      </div>

      <dl className="divide-y divide-[var(--nx-border-subtle)] text-sm">
        <div className="flex justify-between gap-4 px-5 py-3">
          <dt className="text-[var(--nx-text-muted)]">{t("store.pay.accountHolder")}</dt>
          <dd className="text-end font-medium text-[var(--nx-text)]">
            {instructions.accountHolder}
          </dd>
        </div>
        <div className="flex justify-between gap-4 px-5 py-3">
          <dt className="text-[var(--nx-text-muted)]">{t("store.pay.bankName")}</dt>
          <dd className="text-end font-medium text-[var(--nx-text)]">{instructions.bankName}</dd>
        </div>
        <div className="flex justify-between gap-4 px-5 py-3">
          <dt className="text-[var(--nx-text-muted)]">IBAN</dt>
          <dd dir="ltr" className="text-end font-mono text-[0.8125rem] font-medium text-[var(--nx-text)]">
            {instructions.iban}
          </dd>
        </div>
        <div className="flex justify-between gap-4 px-5 py-3">
          <dt className="text-[var(--nx-text-muted)]">{t("store.pay.reference")}</dt>
          <dd dir="ltr" className="text-end font-medium text-[var(--nx-accent)]">
            {instructions.authorizedIdentifier}
          </dd>
        </div>
        <div className="flex justify-between gap-4 px-5 py-3">
          <dt className="text-[var(--nx-text-muted)]">{t("store.pay.orderNumber")}</dt>
          <dd dir="ltr" className="text-end font-mono text-[0.8125rem] font-medium text-[var(--nx-text)]">
            {reference}
          </dd>
        </div>
        {instructions.transferInstructions && (
          <div className="px-5 py-3">
            <dt className="text-[var(--nx-text-muted)]">{t("store.pay.instructionsLabel")}</dt>
            <dd className="mt-1.5 whitespace-pre-line text-[0.8125rem] leading-relaxed text-[var(--nx-text-secondary)]">
              {instructions.transferInstructions}
            </dd>
          </div>
        )}
        {instructions.supportContact && (
          <div className="flex justify-between gap-4 px-5 py-3">
            <dt className="text-[var(--nx-text-muted)]">{t("common.support")}</dt>
            <dd dir="ltr" className="text-end text-[var(--nx-text)]">{instructions.supportContact}</dd>
          </div>
        )}
      </dl>

      <div className="border-t border-[var(--nx-border)] bg-[var(--nx-surface-inset)] px-5 py-3">
        <p className="text-[0.6875rem] leading-relaxed text-[var(--nx-text-muted)]">
          {t("store.pay.disclaimer")}
        </p>
      </div>
    </section>
  );
}
