import { PageHeader } from "@/components/layout/PageHeader";
import { getCopy } from "@/lib/i18n/copy";
import { accountRoleLabel } from "@/lib/i18n/labels";
import type { TranslationKey } from "@/lib/i18n/translations";
import { StatusBadge } from "@/components/ui/StatusBadge";
import { requireSession } from "@/modules/auth/guards";
import { appConfig, integrations } from "@/config";
import { ROLE_PERMISSIONS, ROLES } from "@/modules/auth/permissions";
import { readAiSettings } from "@/lib/services/ai-service";
import { AiSettingsPanel } from "@/components/agents/AiSettingsPanel";
import { TransferAccountsPanel } from "@/components/settings/TransferAccountsPanel";
import { listTransferAccounts } from "@/modules/payments/transfer-accounts";

export const dynamic = "force-dynamic";

/**
 * Settings. Visible to any signed-in administrator, but the sections that
 * change AI settings or integrations require SUPER_ADMIN and are shown
 * disabled for everyone else.
 */
export default async function SettingsPage() {
  const user = await requireSession();
  const { locale, t } = await getCopy();

  const isSuperAdmin = user.role === "SUPER_ADMIN";
  const canEditTransfers = user.permissions.includes("payment_instructions.edit");
  const aiSettings = await readAiSettings();
  const transferAccounts = canEditTransfers ? await listTransferAccounts() : [];

  return (
    <div>
      <PageHeader
        title={t("page.settings.title")}
        description={t("page.settings.subtitle")}
        breadcrumbs={[{ label: t("nav.settings") }]}
      />

      <div className="grid gap-4 lg:grid-cols-2">
        {/* Integrations */}
        <section className="nx-panel overflow-hidden">
          <div className="border-b border-[var(--nx-border)] px-4 py-3">
            <h2 className="text-[0.8125rem] font-semibold text-[var(--nx-text)]">
              {t("settings.integrations")}
            </h2>
          </div>

          <ul className="divide-y divide-[var(--nx-border-subtle)]">
            {Object.entries(integrations).map(([key, integration]) => (
              <li key={key} className="flex items-start justify-between gap-3 px-4 py-3">
                <div className="min-w-0">
                  <p className="text-[0.8125rem] font-medium text-[var(--nx-text)]">
                    {t(`settings.integration.${key}` as TranslationKey)}
                  </p>
                  <p className="mt-0.5 text-xs leading-relaxed text-[var(--nx-text-muted)]">
                    {t(`settings.integration.${key}Body` as TranslationKey)}
                  </p>
                  {!integration.configured && (
                    <p className="mt-1 font-mono text-[0.6875rem] text-[var(--nx-text-subtle)]">
                      {integration.requiredEnv.join(", ")}
                    </p>
                  )}
                </div>

                <StatusBadge tone={integration.configured ? "success" : "neutral"} dot>
                  {integration.configured ? t("settings.configured") : t("settings.notConfigured")}
                </StatusBadge>
              </li>
            ))}
          </ul>

          <div className="border-t border-[var(--nx-border)] px-4 py-3">
            <p className="text-[0.6875rem] leading-relaxed text-[var(--nx-text-subtle)]">
              {t("settings.integrationsNote")}
            </p>
          </div>
        </section>

        {/* Access control */}
        <section className="nx-panel overflow-hidden">
          <div className="border-b border-[var(--nx-border)] px-4 py-3">
            <h2 className="text-[0.8125rem] font-semibold text-[var(--nx-text)]">
              {t("settings.roles")}
            </h2>
          </div>

          <ul className="divide-y divide-[var(--nx-border-subtle)]">
            {ROLES.map((role) => (
              <li key={role} className="flex items-start justify-between gap-3 px-4 py-3">
                <div className="min-w-0">
                  <p className="text-[0.8125rem] text-[var(--nx-text)]">{accountRoleLabel(locale, role)}</p>
                  <p dir="ltr" className="mt-0.5 font-mono text-[0.6875rem] text-[var(--nx-text-subtle)]">
                    {role}
                  </p>
                  <p className="mt-0.5 text-xs text-[var(--nx-text-muted)]">
                    {t("settings.permissionCount", { count: ROLE_PERMISSIONS[role].length })}
                  </p>
                </div>

                <StatusBadge tone={role === user.role ? "accent" : "neutral"}>
                  {role === user.role ? t("common.yourRole") : ""}
                </StatusBadge>
              </li>
            ))}
          </ul>
        </section>

        {/* Session */}
        <section className="nx-panel overflow-hidden">
          <div className="border-b border-[var(--nx-border)] px-4 py-3">
            <h2 className="text-[0.8125rem] font-semibold text-[var(--nx-text)]">{t("settings.session")}</h2>
          </div>

          <dl className="divide-y divide-[var(--nx-border-subtle)] text-[0.8125rem]">
            <div className="flex items-center justify-between gap-3 px-4 py-3">
              <dt className="text-[var(--nx-text-muted)]">{t("common.name")}</dt>
              <dd className="text-[var(--nx-text)]">{user.name}</dd>
            </div>
            <div className="flex items-center justify-between gap-3 px-4 py-3">
              <dt className="text-[var(--nx-text-muted)]">{t("common.email")}</dt>
              <dd className="font-mono text-xs text-[var(--nx-text)]">{user.email}</dd>
            </div>
            <div className="flex items-center justify-between gap-3 px-4 py-3">
              <dt className="text-[var(--nx-text-muted)]">{t("common.role")}</dt>
              <dd className="text-xs text-[var(--nx-text)]">{accountRoleLabel(locale, user.role)}</dd>
            </div>
            <div className="flex items-center justify-between gap-3 px-4 py-3">
              <dt className="text-[var(--nx-text-muted)]">{t("common.sessionId")}</dt>
              <dd className="font-mono text-[0.6875rem] text-[var(--nx-text-subtle)]">
                {user.sessionId}
              </dd>
            </div>
          </dl>
        </section>

        {/* Company */}
        <section className="nx-panel overflow-hidden">
          <div className="border-b border-[var(--nx-border)] px-4 py-3">
            <h2 className="text-[0.8125rem] font-semibold text-[var(--nx-text)]">{t("common.company")}</h2>
          </div>

          <dl className="divide-y divide-[var(--nx-border-subtle)] text-[0.8125rem]">
            <div className="flex items-center justify-between gap-3 px-4 py-3">
              <dt className="text-[var(--nx-text-muted)]">{t("common.name")}</dt>
              <dd className="text-[var(--nx-text)]">{appConfig.companyName}</dd>
            </div>
            <div className="flex items-center justify-between gap-3 px-4 py-3">
              <dt className="text-[var(--nx-text-muted)]">{t("common.localUrl")}</dt>
              <dd className="font-mono text-xs text-[var(--nx-text)]">{appConfig.localUrl}</dd>
            </div>
            <div className="flex items-center justify-between gap-3 px-4 py-3">
              <dt className="text-[var(--nx-text-muted)]">{t("common.administrator")}</dt>
              <dd className="font-mono text-xs text-[var(--nx-text)]">
                {appConfig.administratorEmail}
              </dd>
            </div>
          </dl>
        </section>
      </div>

      {/* AI configuration. Only a SUPER_ADMIN may change it; everyone else
          sees the current state but cannot edit it. */}
      {canEditTransfers ? <TransferAccountsPanel accounts={transferAccounts} /> : null}

      <div className="mt-4">
        {isSuperAdmin ? (
          <AiSettingsPanel settings={aiSettings} />
        ) : (
          <section className="nx-panel p-5">
            <h2 className="text-[0.8125rem] font-semibold text-[var(--nx-text)]">
              {t("settings.aiTitle")}
            </h2>
            <p className="mt-1 text-xs text-[var(--nx-text-muted)]">
              {t("settings.aiBody", { provider: aiSettings.provider, model: aiSettings.model })}
            </p>
          </section>
        )}
      </div>
    </div>
  );
}
