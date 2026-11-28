import { StatusBadge } from "@/components/ui/StatusBadge";
import { EmptyState } from "@/components/ui/EmptyState";

interface InspectionRow {
  id: string;
  status: string;
  checklist: string;
  rejectionReason: string | null;
  notes: string | null;
  inspectedAt: Date | null;
  createdAt: Date;
  order: { id: string; reference: string };
  inspector: { name: string } | null;
}

/**
 * The record of quality inspections.
 *
 * The full checklist is shown for each inspection, so the reason a product
 * was accepted or rejected is always visible.
 */
export function QualityInspectionList({ inspections }: { inspections: InspectionRow[] }) {
  if (inspections.length === 0) {
    return (
      <section className="nx-panel">
        <EmptyState
          title="No inspections recorded"
          description="Quality control records appear here once a product has been checked."
        />
      </section>
    );
  }

  return (
    <section className="nx-panel overflow-hidden">
      <div className="border-b border-[var(--nx-border)] px-4 py-3">
        <h2 className="text-[0.8125rem] font-semibold text-[var(--nx-text)]">
          Quality inspections
        </h2>
      </div>

      <ul className="divide-y divide-[var(--nx-border-subtle)]">
        {inspections.map((inspection) => {
          let checklist: Array<{ label: string; passed: boolean; note?: string | null }> = [];
          try {
            checklist = JSON.parse(inspection.checklist) as typeof checklist;
          } catch {
            checklist = [];
          }

          return (
            <li key={inspection.id} className="px-4 py-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-2">
                  <a
                    href={`/orders/${inspection.order.id}`}
                    className="font-mono text-[0.8125rem] text-[var(--nx-accent)] hover:underline"
                  >
                    {inspection.order.reference}
                  </a>
                  <StatusBadge
                    tone={inspection.status === "passed" ? "success" : "error"}
                    dot
                  >
                    {inspection.status}
                  </StatusBadge>
                </div>
                <span className="text-xs text-[var(--nx-text-subtle)]">
                  {inspection.inspector?.name ?? "unknown"} ·{" "}
                  {new Date(inspection.inspectedAt ?? inspection.createdAt).toLocaleString()}
                </span>
              </div>

              {checklist.length > 0 && (
                <ul className="mt-2 flex flex-wrap gap-x-4 gap-y-1">
                  {checklist.map((check) => (
                    <li key={check.label} className="flex items-center gap-1.5 text-[0.6875rem]">
                      <span
                        className={`inline-block h-1.5 w-1.5 rounded-full ${
                          check.passed ? "bg-[var(--nx-success)]" : "bg-[var(--nx-error)]"
                        }`}
                      />
                      <span
                        className={
                          check.passed ? "text-[var(--nx-text-muted)]" : "text-[var(--nx-error)]"
                        }
                      >
                        {check.label}
                      </span>
                    </li>
                  ))}
                </ul>
              )}

              {inspection.rejectionReason && (
                <p className="mt-2 text-xs italic leading-relaxed text-[var(--nx-error)]">
                  {inspection.rejectionReason}
                </p>
              )}
            </li>
          );
        })}
      </ul>
    </section>
  );
}
