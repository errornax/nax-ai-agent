import { PageHeader } from "@/components/layout/PageHeader";
import { requireSession } from "@/modules/auth/guards";
import { listPendingApprovals } from "@/lib/services/approval-service";
import { ApprovalQueue } from "@/components/approvals/ApprovalQueue";
import { ApprovalHistory } from "@/components/approvals/ApprovalHistory";
import { prisma } from "@/lib/prisma";

export const dynamic = "force-dynamic";

/**
 * The administrator approval centre.
 *
 * Every financial and delivery decision is made here. A decision requires an
 * authenticated administrator, the relevant permission, an explicit
 * confirmation, and a recorded reason.
 */
export default async function ApprovalsPage() {
  await requireSession();

  const pending = await listPendingApprovals();

  const history = await prisma.approval.findMany({
    include: {
      actor: { select: { name: true, role: true } },
      order: { select: { id: true, reference: true, status: true } },
    },
    orderBy: { decidedAt: "desc" },
    take: 50,
  });

  return (
    <div>
      <PageHeader
        title="Approval centre"
        description="Payment, purchase and delivery decisions. Nothing advances without an attributed, confirmed decision from an administrator."
        breadcrumbs={[{ label: "Approvals" }]}
        actions={
          <span className="nexus-badge text-[var(--nx-text-muted)]">
            {pending.length} awaiting decision
          </span>
        }
      />

      <ApprovalQueue items={pending} />
      <ApprovalHistory approvals={history} />
    </div>
  );
}
