import { getPaymentInstructions } from "@/modules/payments/instructions";
import { appConfig } from "@/config";
import { ContactForm } from "@/components/storefront/ContactForm";
import { getCopy } from "@/lib/i18n/copy";
import { CLAUDE_CODE_PRODUCT_ID, manualReviewDraft } from "@/lib/storefront/nax-offering";

export const dynamic = "force-dynamic";

export default async function ContactPage({
  searchParams,
}: {
  searchParams: Promise<{ product?: string; plan?: string }>;
}) {
  const { locale, t } = await getCopy();
  const params = await searchParams;
  const manualReview = params.product === CLAUDE_CODE_PRODUCT_ID;
  const initialMessage = manualReview ? (manualReviewDraft(locale, params.plan) ?? "") : "";
  const instructions = await getPaymentInstructions();

  return (
    <div className="mx-auto max-w-5xl px-4 py-10 sm:px-6">
      <header className="mb-8">
        <h1 className="text-2xl font-semibold tracking-tight text-[var(--nx-text)]">
          {t("store.contact.title")}
        </h1>
        <p className="mt-1.5 text-sm text-[var(--nx-text-muted)]">
          {t("store.contact.subtitle")}
        </p>
      </header>

      <div className="grid gap-6 lg:grid-cols-[1fr_20rem]">
        <ContactForm initialMessage={initialMessage} manualReview={manualReview} />

        <aside className="space-y-4">
          <section className="nx-panel p-5">
            <h2 className="text-sm font-semibold text-[var(--nx-text)]">{t("store.contact.aside")}</h2>
            <dl className="mt-3 space-y-3 text-sm">
              <div>
                <dt className="text-[var(--nx-text-muted)]">{t("common.email")}</dt>
                <dd className="mt-0.5 break-all font-mono text-xs text-[var(--nx-text)]">
                  {instructions.supportContact ?? appConfig.administratorEmail}
                </dd>
              </div>
            </dl>
          </section>

          <section className="nx-panel p-5">
            <h2 className="text-sm font-semibold text-[var(--nx-text)]">{t("store.contact.faq")}</h2>

            <dl className="mt-3 space-y-4 text-[0.8125rem] leading-relaxed">
              <div>
                <dt className="font-medium text-[var(--nx-text)]">
                  {t("store.contact.q1")}
                </dt>
                <dd className="mt-1 text-[var(--nx-text-muted)]">{t("store.contact.a1")}</dd>
              </div>

              <div>
                <dt className="font-medium text-[var(--nx-text)]">
                  {t("store.contact.q2")}
                </dt>
                <dd className="mt-1 text-[var(--nx-text-muted)]">{t("store.contact.a2")}</dd>
              </div>

              <div>
                <dt className="font-medium text-[var(--nx-text)]">{t("store.contact.q3")}</dt>
                <dd className="mt-1 text-[var(--nx-text-muted)]">{t("store.contact.a3")}</dd>
              </div>

              <div>
                <dt className="font-medium text-[var(--nx-text)]">
                  {t("store.contact.q4")}
                </dt>
                <dd className="mt-1 text-[var(--nx-text-muted)]">{t("store.contact.a4")}</dd>
              </div>
            </dl>
          </section>
        </aside>
      </div>
    </div>
  );
}
