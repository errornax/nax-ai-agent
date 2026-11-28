import { PageHeader } from "@/components/layout/PageHeader";
import { requirePermission } from "@/modules/auth/guards";
import { prisma } from "@/lib/prisma";
import { DeliveryQueue } from "@/components/delivery/DeliveryQueue";
import { QualityInspectionList } from "@/components/delivery/QualityInspectionList";

export const dynamic = "force-dynamic";

/**
 * Digital delivery.
 *
 * Only orders that have passed every delivery condition appear here. An
 * order with a rejected inspection never appears in the delivery queue.
 */
export default async function DeliveryPage() {
  await requirePermission("deliveries.view");

  const orders = await prisma.order.findMany({
    include: {
      customer: true,
      items: true,
      approvals: true,
      codes: true,
      purchase: true,
      inspections: { orderBy: { createdAt: "desc" }, take: 1 },
      deliveries: { orderBy: { createdAt: "desc" } },
      emails: { orderBy: { createdAt: "desc" }, take: 1 },
    },
    where: {
      status: {
        in: [
          "PURCHASE_COMPLETED",
          "QUALITY_CHECK",
          "QUALITY_APPROVED",
          "DELIVERY_AUTHORIZED",
          "DELIVERY_IN_PROGRESS",
        ],
      },
    },
    orderBy: { updatedAt: "asc" },
  });

  const inspections = await prisma.qualityInspection.findMany({
    include: {
      order: { select: { id: true, reference: true } },
      inspector: { select: { name: true } },
    },
    orderBy: { inspectedAt: "desc" },
    take: 40,
  });

  return (
    <div>
      <PageHeader
        title="Digital delivery"
        description="Product codes retrieved from the supplier, quality control, and the delivery of the product to the customer."
        breadcrumbs={[{ label: "Delivery" }]}
        actions={
          <span className="nexus-badge text-[var(--nx-text-muted)]">
            {orders.length} order{orders.length === 1 ? "" : "s"}
          </span>
        }
      />

      <DeliveryQueue orders={orders} />
      <QualityInspectionList inspections={inspections} />
    </div>
  );
}
