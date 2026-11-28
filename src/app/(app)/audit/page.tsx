import { prisma } from "@/lib/prisma";
import { requireSession } from "@/modules/auth/guards";
import { PageHeader } from "@/components/layout/PageHeader";
import { EmptyState } from "@/components/ui/EmptyState";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/Table";

export const dynamic = "force-dynamic";

export default async function AuditPage() {
  // Every page in this group requires a valid administrator session.
  await requireSession();

  const entries = await prisma.auditLog.findMany({
    include: {
      actor: { select: { name: true } },
      order: { select: { reference: true } },
    },
    orderBy: { createdAt: "desc" },
    take: 200,
  });

  return (
    <div>
      <PageHeader
        title="Audit Trail"
        description="Append-only record of every business action."
        breadcrumbs={[{ label: "Audit Trail" }]}
        actions={
          <span className="nexus-badge text-[var(--nx-text-muted)]">
            {entries.length} entries
          </span>
        }
      />

      <section className="nx-panel overflow-hidden">
        {entries.length === 0 ? (
          <EmptyState
            title="No audited activity yet"
            description="Actions appear as soon as the workflow runs."
          />
        ) : (
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Action</TableHead>
                <TableHead>Entity</TableHead>
                <TableHead>Actor</TableHead>
                <TableHead>Order</TableHead>
                <TableHead>Detail</TableHead>
                <TableHead align="end">When</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {entries.map((entry) => (
                <TableRow key={entry.id}>
                  <TableCell>
                    <span className="font-mono text-[0.75rem] text-[var(--nx-accent)]">
                      {entry.action}
                    </span>
                  </TableCell>
                  <TableCell secondary={entry.entityId}>{entry.entityType}</TableCell>
                  <TableCell>{entry.actor?.name ?? "System"}</TableCell>
                  <TableCell>
                    <span className="font-mono text-xs text-[var(--nx-text-secondary)]">
                      {entry.order?.reference ?? "—"}
                    </span>
                  </TableCell>
                  <TableCell>
                    <code className="block max-w-xs truncate text-[0.6875rem] text-[var(--nx-text-muted)]">
                      {entry.detail}
                    </code>
                  </TableCell>
                  <TableCell align="end" className="whitespace-nowrap text-[var(--nx-text-muted)]">
                    {new Date(entry.createdAt).toLocaleString()}
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        )}
      </section>
    </div>
  );
}
