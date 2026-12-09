import Link from "next/link";
import { appConfig } from "@/config";
import { formatMoney } from "@/lib/i18n/format";
import { translate } from "@/lib/i18n/locale";
import type { Locale } from "@/lib/i18n/translations";
import {
  CLAUDE_CODE_PRODUCT_NAME,
  claudeCodeAudience,
  claudeCodeBenefits,
  claudeCodeContactBody,
  claudeCodeCtas,
  claudeCodeFaq,
  claudeCodeFeatures,
  claudeCodeFeaturesIntro,
  claudeCodeHero,
  claudeCodeIntroduction,
  claudeCodeModelDisclaimer,
  claudeCodeModels,
  claudeCodePlans,
  claudeCodePurchaseNotice,
  claudeCodeSections,
  planCheckoutHref,
  planDurationLabel,
  planSessionLabel,
  textFor,
} from "@/lib/storefront/nax-offering";

function SectionHeading({ id, title }: { id: string; title: string }) {
  return (
    <h2 id={id} className="text-lg font-semibold tracking-tight text-[var(--nx-text)]">
      {title}
    </h2>
  );
}

export function NaxHero({ locale }: { locale: Locale }) {
  return (
    <section className="border-b border-[var(--nx-border)] bg-[var(--nx-bg-subtle)]">
      <div className="mx-auto max-w-6xl px-4 py-16 sm:px-6 sm:py-20">
        <div className="max-w-3xl">
          <p className="text-sm font-semibold tracking-[0.22em] text-[var(--nx-text)]">{translate(locale, "store.brand")}</p>
          <h1 className="mt-4 text-3xl font-semibold leading-snug tracking-[-0.02em] text-[var(--nx-text)] sm:text-4xl">
            {textFor(locale, claudeCodeHero.headline)}
          </h1>
          <p className="mt-5 max-w-2xl text-[0.9375rem] leading-relaxed text-[var(--nx-text-muted)]">
            {textFor(locale, claudeCodeHero.description)}
          </p>
          <div className="mt-8 flex flex-wrap items-center gap-3">
            <a
              href="#plans"
              className="inline-flex h-11 items-center rounded-[10px] bg-[var(--nx-accent)] px-5 text-sm font-medium text-[var(--nx-accent-fg)] transition hover:bg-[var(--nx-accent-hover)]"
            >
              {textFor(locale, claudeCodeCtas.plans)}
            </a>
            <a
              href="#service"
              className="inline-flex h-11 items-center rounded-[10px] border border-[var(--nx-border-strong)] px-5 text-sm font-medium text-[var(--nx-text-secondary)] transition hover:border-[var(--nx-accent-border)] hover:text-[var(--nx-text)]"
            >
              {textFor(locale, claudeCodeCtas.service)}
            </a>
          </div>
        </div>
      </div>
    </section>
  );
}

export function NaxOffering({ locale }: { locale: Locale }) {
  return (
    <>
      <section id="service" className="mx-auto max-w-6xl scroll-mt-20 px-4 py-14 sm:px-6" aria-labelledby="service-heading">
        <p className="nx-eyebrow">{textFor(locale, claudeCodeSections.service)}</p>
        <SectionHeading id="service-heading" title={CLAUDE_CODE_PRODUCT_NAME} />
        <div className="mt-4 max-w-3xl space-y-4 text-[0.9375rem] leading-relaxed text-[var(--nx-text-secondary)]">
          <p>{textFor(locale, claudeCodeIntroduction)}</p>
        </div>
        <ul className="mt-6 grid gap-3 sm:grid-cols-3">
          {claudeCodeBenefits.map((benefit) => (
            <li key={benefit.en} className="nx-panel p-4 text-sm leading-relaxed text-[var(--nx-text-secondary)]">
              {textFor(locale, benefit)}
            </li>
          ))}
        </ul>
      </section>

      <section id="models" className="scroll-mt-20 border-t border-[var(--nx-border)] bg-[var(--nx-bg-subtle)]" aria-labelledby="models-heading">
        <div className="mx-auto max-w-6xl px-4 py-14 sm:px-6">
          <SectionHeading id="models-heading" title={textFor(locale, claudeCodeSections.models)} />
          <p className="mt-3 max-w-3xl text-sm leading-relaxed text-[var(--nx-text-muted)]">
            {textFor(locale, claudeCodeModelDisclaimer)}
          </p>
          <ul className="mt-6 grid gap-3 sm:grid-cols-2">
            {claudeCodeModels.map((model) => (
              <li key={model} className="nx-panel px-4 py-3 text-sm font-medium text-[var(--nx-text)]">
                {model}
              </li>
            ))}
          </ul>
        </div>
      </section>

      <section id="plans" className="mx-auto max-w-6xl scroll-mt-20 px-4 py-14 sm:px-6" aria-labelledby="plans-heading">
        <SectionHeading id="plans-heading" title={textFor(locale, claudeCodeSections.plans)} />
        <p className="mt-3 max-w-3xl text-sm leading-relaxed text-[var(--nx-text-muted)]">
          {textFor(locale, claudeCodePurchaseNotice)}
        </p>
        <ul className="mt-6 grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
          {claudeCodePlans.map((plan) => (
            <li key={plan.id} data-nax-plan={plan.id} className="nx-panel flex flex-col p-5">
              <h3 className="text-sm font-semibold text-[var(--nx-text)]">{textFor(locale, plan.name)}</h3>
              <p className="mt-4 text-2xl font-semibold tabular-nums tracking-tight text-[var(--nx-text)]">
                {formatMoney(locale, plan.priceSar, "SAR")}
              </p>
              <dl className="mt-4 space-y-2 text-[0.8125rem] text-[var(--nx-text-secondary)]">
                <div className="flex items-baseline justify-between gap-3">
                  <dt className="text-[var(--nx-text-muted)]">{translate(locale, "store.plan.duration")}</dt>
                  <dd>{planDurationLabel(locale, plan.durationDays)}</dd>
                </div>
                <div className="flex items-baseline justify-between gap-3">
                  <dt className="text-[var(--nx-text-muted)]">{translate(locale, "store.plan.sessions")}</dt>
                  <dd className="text-end">{planSessionLabel(locale, plan.concurrentSessions)}</dd>
                </div>
              </dl>
              <p className="mt-4 flex-1 text-[0.8125rem] leading-relaxed text-[var(--nx-text-muted)]">
                {textFor(locale, plan.description)}
              </p>
              <Link
                href={planCheckoutHref(plan.id)}
                className="mt-5 inline-flex h-10 items-center justify-center rounded-[10px] border border-[var(--nx-border-strong)] px-3 text-sm font-medium text-[var(--nx-text)] transition hover:border-[var(--nx-accent-border)]"
              >
                {textFor(locale, claudeCodeCtas.purchase)}
              </Link>
            </li>
          ))}
        </ul>
      </section>

      <section id="features" className="scroll-mt-20 border-t border-[var(--nx-border)]" aria-labelledby="features-heading">
        <div className="mx-auto max-w-6xl px-4 py-14 sm:px-6">
          <SectionHeading id="features-heading" title={textFor(locale, claudeCodeSections.features)} />
          <p className="mt-3 max-w-3xl text-sm leading-relaxed text-[var(--nx-text-muted)]">
            {textFor(locale, claudeCodeFeaturesIntro)}
          </p>
          <ul className="mt-6 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {claudeCodeFeatures.map((feature) => (
              <li key={feature.en} className="rounded-[12px] border border-[var(--nx-border)] px-4 py-3 text-sm text-[var(--nx-text-secondary)]">
                {textFor(locale, feature)}
              </li>
            ))}
          </ul>
        </div>
      </section>

      <section id="audience" className="scroll-mt-20 border-t border-[var(--nx-border)] bg-[var(--nx-bg-subtle)]" aria-labelledby="audience-heading">
        <div className="mx-auto max-w-6xl px-4 py-14 sm:px-6">
          <SectionHeading id="audience-heading" title={textFor(locale, claudeCodeSections.audience)} />
          <ul className="mt-6 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {claudeCodeAudience.map((item) => (
              <li key={item.en} className="text-sm text-[var(--nx-text-secondary)]">
                {textFor(locale, item)}
              </li>
            ))}
          </ul>
        </div>
      </section>

      <section id="faq" className="mx-auto max-w-6xl scroll-mt-20 px-4 py-14 sm:px-6" aria-labelledby="faq-heading">
        <SectionHeading id="faq-heading" title={textFor(locale, claudeCodeSections.faq)} />
        <dl className="mt-6 max-w-3xl divide-y divide-[var(--nx-border)] border-y border-[var(--nx-border)]">
          {claudeCodeFaq.map((item) => (
            <div key={item.question.en} className="py-4">
              <dt className="text-sm font-medium text-[var(--nx-text)]">{textFor(locale, item.question)}</dt>
              <dd className="mt-1.5 text-[0.8125rem] leading-relaxed text-[var(--nx-text-muted)]">
                {textFor(locale, item.answer)}
              </dd>
            </div>
          ))}
        </dl>
      </section>
    </>
  );
}

export function NaxContact({ locale }: { locale: Locale }) {
  return (
    <section id="contact" className="scroll-mt-20 border-t border-[var(--nx-border)]" aria-labelledby="contact-heading">
      <div className="mx-auto grid max-w-6xl gap-6 px-4 py-14 sm:px-6 md:grid-cols-[1.4fr_1fr]">
        <div>
          <SectionHeading id="contact-heading" title={textFor(locale, claudeCodeSections.contact)} />
          <p className="mt-3 max-w-xl text-sm leading-relaxed text-[var(--nx-text-muted)]">
            {textFor(locale, claudeCodeContactBody)}
          </p>
          <div className="mt-6 flex flex-wrap gap-3">
            <Link
              href="/storefront/contact"
              className="inline-flex h-11 items-center rounded-[10px] bg-[var(--nx-accent)] px-5 text-sm font-medium text-[var(--nx-accent-fg)] transition hover:bg-[var(--nx-accent-hover)]"
            >
              {textFor(locale, claudeCodeSections.contact)}
            </Link>
            <Link
              href="/storefront/track"
              className="inline-flex h-11 items-center rounded-[10px] border border-[var(--nx-border-strong)] px-5 text-sm font-medium text-[var(--nx-text-secondary)] transition hover:border-[var(--nx-accent-border)] hover:text-[var(--nx-text)]"
            >
              {translate(locale, "store.track")}
            </Link>
          </div>
        </div>
        <div id="contact" className="nx-panel p-5">
          <p className="nx-eyebrow">{translate(locale, "common.email")}</p>
          <p className="mt-2 break-all font-mono text-xs text-[var(--nx-text)]" dir="ltr">
            {appConfig.administratorEmail}
          </p>
        </div>
      </div>
    </section>
  );
}
