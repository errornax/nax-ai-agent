import { StatusBadge } from "@/components/ui/StatusBadge";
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
export function ApprovalHistory({ approvals }: { approvals: ApprovalHistoryEntry[] }) {
  if (approvals.length === 0) {
    return (
      <section className="nx-panel">
        <EmptyState
          title="No decisions recorded yet"
          description="Every approval, rejection and review request will be listed here."
        />
      </section>
    );
  }

  return (
    <section className="nx-panel overflow-hidden">
      <div className="border-b border-[var(--nx-border)] px-4 py-3">
        <h2 className="text-[0.8125rem] font-semibold text-[var(--nx-text)]">Decision history</h2>
      </div>

      <ul className="divide-y divide-[var(--nx-border-subtle)]">
        {approvals.map((approval) => (
          <li key={approval.id} className="px-4 py-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-[0.8125rem] font-medium text-[var(--nx-text)]">
                  {approval.stage.replace(/_/g, " ")}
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
                  {approval.status}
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
                {approval.decidedAt ? new Date(approval.decidedAt).toLocaleString() : ""}
              </span>
            </div>

            {approval.actor && (
              <p className="mt-1 text-xs text-[var(--nx-text-muted)]">
                {approval.actor.name} · {approval.actor.role.replace(/_/g, " ").toLowerCase()}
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
