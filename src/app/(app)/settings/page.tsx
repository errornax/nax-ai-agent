import { PageHeader } from "@/components/layout/PageHeader";
import { StatusBadge } from "@/components/ui/StatusBadge";
import { requireSession } from "@/modules/auth/guards";
import { appConfig, integrations } from "@/config";
import { ROLE_PERMISSIONS, ROLES } from "@/modules/auth/permissions";
import { readAiSettings } from "@/lib/services/ai-service";
import { AiSettingsPanel } from "@/components/agents/AiSettingsPanel";

export const dynamic = "force-dynamic";

/**
 * Settings. Visible to any signed-in administrator, but the sections that
 * change AI settings or integrations require SUPER_ADMIN and are shown
 * disabled for everyone else.
 */
export default async function SettingsPage() {
  const user = await requireSession();

  const isSuperAdmin = user.role === "SUPER_ADMIN";
  const aiSettings = await readAiSettings();

  return (
    <div>
      <PageHeader
        title="Settings"
        description="System configuration, integrations and access control."
        breadcrumbs={[{ label: "Settings" }]}
      />

      <div className="grid gap-4 lg:grid-cols-2">
        {/* Integrations */}
        <section className="nx-panel overflow-hidden">
          <div className="border-b border-[var(--nx-border)] px-4 py-3">
            <h2 className="text-[0.8125rem] font-semibold text-[var(--nx-text)]">
              Integrations
            </h2>
          </div>

          <ul className="divide-y divide-[var(--nx-border-subtle)]">
            {Object.entries(integrations).map(([key, integration]) => (
              <li key={key} className="flex items-start justify-between gap-3 px-4 py-3">
                <div className="min-w-0">
                  <p className="text-[0.8125rem] font-medium text-[var(--nx-text)]">
                    {key === "alRajhi" ? "Al Rajhi" : key.charAt(0).toUpperCase() + key.slice(1)}
                  </p>
                  <p className="mt-0.5 text-xs leading-relaxed text-[var(--nx-text-muted)]">
                    {integration.description}
                  </p>
                  {!integration.configured && (
                    <p className="mt-1 font-mono text-[0.6875rem] text-[var(--nx-text-subtle)]">
                      {integration.requiredEnv.join(", ")}
                    </p>
                  )}
                </div>

                <StatusBadge tone={integration.configured ? "success" : "neutral"} dot>
                  {integration.configured ? "Configured" : "Not configured"}
                </StatusBadge>
              </li>
            ))}
          </ul>

          <div className="border-t border-[var(--nx-border)] px-4 py-3">
            <p className="text-[0.6875rem] leading-relaxed text-[var(--nx-text-subtle)]">
              Configuring integrations requires the SUPER_ADMIN role and the{" "}
              <code className="font-mono">integrations.configure</code> permission.
            </p>
          </div>
        </section>

        {/* Access control */}
        <section className="nx-panel overflow-hidden">
          <div className="border-b border-[var(--nx-border)] px-4 py-3">
            <h2 className="text-[0.8125rem] font-semibold text-[var(--nx-text)]">
              Roles and permissions
            </h2>
          </div>

          <ul className="divide-y divide-[var(--nx-border-subtle)]">
            {ROLES.map((role) => (
              <li key={role} className="flex items-start justify-between gap-3 px-4 py-3">
                <div className="min-w-0">
                  <p className="font-mono text-[0.75rem] text-[var(--nx-text)]">{role}</p>
                  <p className="mt-0.5 text-xs text-[var(--nx-text-muted)]">
                    {ROLE_PERMISSIONS[role].length} permissions
                  </p>
                </div>

                <StatusBadge tone={role === user.role ? "accent" : "neutral"}>
                  {role === user.role ? "Your role" : ""}
                </StatusBadge>
              </li>
            ))}
          </ul>
        </section>

        {/* Session */}
        <section className="nx-panel overflow-hidden">
          <div className="border-b border-[var(--nx-border)] px-4 py-3">
            <h2 className="text-[0.8125rem] font-semibold text-[var(--nx-text)]">Your session</h2>
          </div>

          <dl className="divide-y divide-[var(--nx-border-subtle)] text-[0.8125rem]">
            <div className="flex items-center justify-between gap-3 px-4 py-3">
              <dt className="text-[var(--nx-text-muted)]">Name</dt>
              <dd className="text-[var(--nx-text)]">{user.name}</dd>
            </div>
            <div className="flex items-center justify-between gap-3 px-4 py-3">
              <dt className="text-[var(--nx-text-muted)]">Email</dt>
              <dd className="font-mono text-xs text-[var(--nx-text)]">{user.email}</dd>
            </div>
            <div className="flex items-center justify-between gap-3 px-4 py-3">
              <dt className="text-[var(--nx-text-muted)]">Role</dt>
              <dd className="font-mono text-xs text-[var(--nx-text)]">{user.role}</dd>
            </div>
            <div className="flex items-center justify-between gap-3 px-4 py-3">
              <dt className="text-[var(--nx-text-muted)]">Session id</dt>
              <dd className="font-mono text-[0.6875rem] text-[var(--nx-text-subtle)]">
                {user.sessionId}
              </dd>
            </div>
          </dl>
        </section>

        {/* Company */}
        <section className="nx-panel overflow-hidden">
          <div className="border-b border-[var(--nx-border)] px-4 py-3">
            <h2 className="text-[0.8125rem] font-semibold text-[var(--nx-text)]">Company</h2>
          </div>

          <dl className="divide-y divide-[var(--nx-border-subtle)] text-[0.8125rem]">
            <div className="flex items-center justify-between gap-3 px-4 py-3">
              <dt className="text-[var(--nx-text-muted)]">Name</dt>
              <dd className="text-[var(--nx-text)]">{appConfig.companyName}</dd>
            </div>
            <div className="flex items-center justify-between gap-3 px-4 py-3">
              <dt className="text-[var(--nx-text-muted)]">Local URL</dt>
              <dd className="font-mono text-xs text-[var(--nx-text)]">{appConfig.localUrl}</dd>
            </div>
            <div className="flex items-center justify-between gap-3 px-4 py-3">
              <dt className="text-[var(--nx-text-muted)]">Administrator</dt>
              <dd className="font-mono text-xs text-[var(--nx-text)]">
                {appConfig.administratorEmail}
              </dd>
            </div>
          </dl>
        </section>
      </div>

      {/* AI configuration. Only a SUPER_ADMIN may change it; everyone else
          sees the current state but cannot edit it. */}
      <div className="mt-4">
        {isSuperAdmin ? (
          <AiSettingsPanel settings={aiSettings} />
        ) : (
          <section className="nx-panel p-5">
            <h2 className="text-[0.8125rem] font-semibold text-[var(--nx-text)]">
              AI model configuration
            </h2>
            <p className="mt-1 text-xs text-[var(--nx-text-muted)]">
              The provider is {aiSettings.provider} using {aiSettings.model}. Changing this
              requires the SUPER_ADMIN role and the <code className="font-mono">ai_settings.change</code>{" "}
              permission.
            </p>
          </section>
        )}
      </div>
    </div>
  );
}
