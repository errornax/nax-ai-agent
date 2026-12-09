import { prisma } from "@/lib/prisma";
import { getCopy } from "@/lib/i18n/copy";
import { employeeDisplayName, employeeInitials } from "@/lib/employees/display-name";
import { agentStatusLabel, recordStatusLabel } from "@/lib/i18n/labels";
import { requireSession } from "@/modules/auth/guards";
import { PageHeader } from "@/components/layout/PageHeader";
import { StatusBadge } from "@/components/ui/StatusBadge";
import { EmptyState } from "@/components/ui/EmptyState";
import type { BadgeTone } from "@/components/ui/StatusBadge";

export const dynamic = "force-dynamic";

function agentTone(status: string): BadgeTone {
  if (status === "working") return "success";
  if (status === "waiting") return "warning";
  if (status === "error") return "error";
  if (status === "idle") return "accent";
  return "neutral";
}

export default async function EmployeesPage() {
  // Every page in this group requires a valid administrator session.
  await requireSession();
  const { locale, t } = await getCopy();

  const employees = await prisma.employee.findMany({
    include: { workstations: true, tasks: { orderBy: { createdAt: "desc" }, take: 5 } },
    orderBy: { role: "asc" },
  });

  return (
    <div>
      <PageHeader
        title={t("employees.title")}
        description={t("page.employees.subtitle")}
        breadcrumbs={[{ label: t("nav.employees") }]}
        actions={
          <span className="nexus-badge text-[var(--nx-text-muted)]">
            {employees.length} agents
          </span>
        }
      />

      {employees.length === 0 ? (
        <div className="nx-panel">
          <EmptyState
            title={t("employees.empty.title")}
            description={t("empty.employees")}
          />
        </div>
      ) : (
        <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
          {employees.map((employee) => (
            <article key={employee.id} className="nx-panel flex flex-col p-5">
              <div className="flex items-start justify-between gap-3">
                <div className="flex min-w-0 items-center gap-3">
                  <span className="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-[var(--nx-accent-muted)] text-[0.8125rem] font-semibold text-[var(--nx-accent)]">
                    {employeeInitials(employeeDisplayName(employee.role, locale, employee.name))}
                  </span>
                  <div className="min-w-0">
                    <h2 className="truncate text-sm font-semibold text-[var(--nx-text)]">
                      {employeeDisplayName(employee.role, locale, employee.name)}
                    </h2>
                    <p className="truncate text-xs text-[var(--nx-text-muted)]">
                      {employee.title}
                    </p>
                  </div>
                </div>

                <StatusBadge tone={agentTone(employee.agentStatus)} dot>
                  {agentStatusLabel(locale, employee.agentStatus)}
                </StatusBadge>
              </div>

              <dl className="mt-4 grid grid-cols-2 gap-x-4 gap-y-3 border-t border-[var(--nx-border-subtle)] pt-4 text-xs">
                <div className="min-w-0">
                  <dt className="text-[var(--nx-text-subtle)]">{t("employees.workstation")}</dt>
                  <dd className="mt-0.5 truncate text-[var(--nx-text-secondary)]">
                    {employee.workstations[0]?.label ?? "—"}
                  </dd>
                </div>
                <div className="min-w-0">
                  <dt className="text-[var(--nx-text-subtle)]">{t("employees.roleKey")}</dt>
                  <dd className="mt-0.5 truncate font-mono text-[var(--nx-text-secondary)]">
                    {employee.role}
                  </dd>
                </div>
                <div className="col-span-2">
                  <dt className="text-[var(--nx-text-subtle)]">{t("employees.currentTask")}</dt>
                  <dd className="mt-0.5 text-[var(--nx-text-secondary)]">
                    {employee.currentTask ?? t("employees.idle")}
                  </dd>
                </div>
              </dl>

              <div className="mt-auto pt-4">
                <p className="nx-eyebrow">{t("employees.recentTasks")}</p>
                {employee.tasks.length === 0 ? (
                  <p className="mt-1.5 text-xs text-[var(--nx-text-subtle)]">{t("empty.tasks")}</p>
                ) : (
                  <ul className="mt-1.5 space-y-1">
                    {employee.tasks.map((task) => (
                      <li
                        key={task.id}
                        className="flex items-center justify-between gap-2 text-xs"
                      >
                        <span className="truncate text-[var(--nx-text-secondary)]">
                          {task.title}
                        </span>
                        <span className="shrink-0 text-[var(--nx-text-subtle)]">
                          {recordStatusLabel(locale, task.status)}
                        </span>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            </article>
          ))}
        </div>
      )}
    </div>
  );
}
