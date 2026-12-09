import { StatusBadge } from "@/components/ui/StatusBadge";
import { formatDateTime } from "@/lib/i18n/format";
import { getCopy } from "@/lib/i18n/copy";
import { recordStatusLabel } from "@/lib/i18n/labels";
import { EmptyState } from "@/components/ui/EmptyState";

interface TaskRow {
  id: string;
  title: string;
  status: string;
  priority: string;
  employee: string | null;
  orderReference: string | null;
  createdAt: string;
  completedAt: string | null;
}

function tone(status: string): "success" | "error" | "warning" | "neutral" | "accent" {
  if (status === "completed") return "success";
  if (status === "failed") return "error";
  if (status === "blocked") return "warning";
  if (status === "in_progress") return "accent";
  return "neutral";
}

/**
 * The task queue.
 */
export async function TaskQueueTable({ tasks }: { tasks: TaskRow[] }) {
  const { locale, t } = await getCopy();
  if (tasks.length === 0) {
    return (
      <section className="nx-panel">
        <EmptyState
          title={t("empty.queue.title")}
          description={t("empty.queue.description")}
        />
      </section>
    );
  }

  return (
    <section className="nx-panel overflow-hidden">
      <div className="border-b border-[var(--nx-border)] px-4 py-3">
        <h2 className="text-[0.8125rem] font-semibold text-[var(--nx-text)]">{t("agents.queue")}</h2>
      </div>

      <div className="overflow-x-auto">
        <table className="w-full text-[0.8125rem]">
          <thead>
            <tr className="border-b border-[var(--nx-border)] text-xs text-[var(--nx-text-muted)]">
              <th className="px-4 py-2.5 text-start font-medium">{t("common.task")}</th>
              <th className="px-4 py-2.5 text-start font-medium">{t("common.agent")}</th>
              <th className="px-4 py-2.5 text-start font-medium">{t("common.status")}</th>
              <th className="px-4 py-2.5 text-start font-medium">{t("common.priority")}</th>
              <th className="px-4 py-2.5 text-start font-medium">{t("common.created")}</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[var(--nx-border-subtle)]">
            {tasks.map((task) => (
              <tr key={task.id}>
                <td className="px-4 py-2.5">
                  <span className="text-[var(--nx-text)]">{task.title}</span>
                  {task.orderReference && (
                    <span className="ms-2 font-mono text-[0.6875rem] text-[var(--nx-text-subtle)]">
                      {task.orderReference}
                    </span>
                  )}
                </td>
                <td className="px-4 py-2.5 text-[var(--nx-text-secondary)]">
                  {task.employee ?? "—"}
                </td>
                <td className="px-4 py-2.5">
                  <StatusBadge tone={tone(task.status)} dot>
                    {recordStatusLabel(locale, task.status)}
                  </StatusBadge>
                </td>
                <td className="px-4 py-2.5 text-[var(--nx-text-secondary)]">{task.priority}</td>
                <td className="px-4 py-2.5 tabular-nums text-[var(--nx-text-subtle)]">
                  {formatDateTime(locale, task.createdAt)}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}
