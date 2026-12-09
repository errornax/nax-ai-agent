import { StatusBadge } from "@/components/ui/StatusBadge";
import { formatDateTime } from "@/lib/i18n/format";
import { getCopy } from "@/lib/i18n/copy";
import { employeeDisplayName } from "@/lib/employees/display-name";
import { accountRoleLabel, approvalStageLabel, recordStatusLabel } from "@/lib/i18n/labels";
import { EmptyState } from "@/components/ui/EmptyState";

interface ApprovalHistoryEntry {
  id: string;
  stage: string;
  status: string;
  decisionNote: string | null;
  decidedAt: Date | null;
  createdAt: Date;
  actor: { name: string; role: string } | null;
  order: { id: string; reference: string; status: string } | null;
}

/**
 * The record of decisions already made.
 *
 * Every entry names the administrator who made it, so the decision history is
 * always attributable.
 */
export async function ApprovalHistory({ approvals }: { approvals: ApprovalHistoryEntry[] }) {
  const { locale, t } = await getCopy();
  if (approvals.length === 0) {
    return (
      <section className="nx-panel">
        <EmptyState
          title={t("empty.approvals.title")}
          description={t("empty.approvals.description")}
        />
      </section>
    );
  }

  return (
    <section className="nx-panel overflow-hidden">
      <div className="border-b border-[var(--nx-border)] px-4 py-3">
        <h2 className="text-[0.8125rem] font-semibold text-[var(--nx-text)]">{t("approval.history")}</h2>
      </div>

      <ul className="divide-y divide-[var(--nx-border-subtle)]">
        {approvals.map((approval) => (
          <li key={approval.id} className="px-4 py-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-[0.8125rem] font-medium text-[var(--nx-text)]">
                  {approvalStageLabel(locale, approval.stage)}
                </span>
                <StatusBadge
                  tone={
                    approval.status === "approved"
                      ? "success"
                      : approval.status === "rejected"
                        ? "error"
                        : "warning"
                  }
                >
                  {recordStatusLabel(locale, approval.status)}
                </StatusBadge>
                {approval.order && (
                  <a
                    href={`/orders/${approval.order.id}`}
                    className="font-mono text-xs text-[var(--nx-accent)] hover:underline"
                  >
                    {approval.order.reference}
                  </a>
                )}
              </div>

              <span className="text-xs text-[var(--nx-text-subtle)]">
                {approval.decidedAt ? formatDateTime(locale, approval.decidedAt) : ""}
              </span>
            </div>

            {approval.actor && (
              <p className="mt-1 text-xs text-[var(--nx-text-muted)]">
                {employeeDisplayName(approval.actor.role, locale, approval.actor.name)} ·{" "}
                {accountRoleLabel(locale, approval.actor.role)}
              </p>
            )}

            {approval.decisionNote && (
              <p className="mt-1 text-xs italic leading-relaxed text-[var(--nx-text-secondary)]">
                {approval.decisionNote}
              </p>
            )}
          </li>
        ))}
      </ul>
    </section>
  );
}
