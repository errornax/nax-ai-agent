import { PageHeader } from "@/components/layout/PageHeader";
import { getCopy } from "@/lib/i18n/copy";
import { requirePermission } from "@/modules/auth/guards";
import { moneyString } from "@/lib/money";
import { prisma } from "@/lib/prisma";
import { DeliveryQueue } from "@/components/delivery/DeliveryQueue";
import { EmailRecoveryPanel } from "@/components/delivery/EmailRecoveryPanel";
import { QualityInspectionList } from "@/components/delivery/QualityInspectionList";
import { listInFlightDispatches } from "@/lib/services/email-service";

export const dynamic = "force-dynamic";

/**
 * Digital delivery.
 *
 * Only orders that have passed every delivery condition appear here. An
 * order with a rejected inspection never appears in the delivery queue.
 */
export default async function DeliveryPage() {
  const user = await requirePermission("deliveries.view");
  const canRecoverEmail = user.permissions.includes("deliveries.execute");
  const { t } = await getCopy();
  const staleEmails = canRecoverEmail ? await listInFlightDispatches() : [];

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
      inspector: { select: { name: true, role: true } },
    },
    orderBy: { inspectedAt: "desc" },
    take: 40,
  });

  return (
    <div>
      <PageHeader
        title={t("page.delivery.title")}
        description={t("page.delivery.subtitle")}
        breadcrumbs={[{ label: t("nav.delivery") }]}
        actions={
          <span className="nexus-badge text-[var(--nx-text-muted)]">
            {orders.length} order{orders.length === 1 ? "" : "s"}
          </span>
        }
      />

      {canRecoverEmail ? (
        <EmailRecoveryPanel
          dispatches={staleEmails.map((dispatch) => ({
            id: dispatch.id,
            orderReference: dispatch.orderReference,
            codeCount: dispatch.codeCount,
            createdAt: dispatch.createdAt.toISOString(),
          }))}
        />
      ) : null}
      <DeliveryQueue
        orders={orders.map((order) => ({
          id: order.id,
          reference: order.reference,
          status: order.status,
          totalAmount: moneyString(order.totalAmount),
          currency: order.currency,
          customer: { name: order.customer.name, email: order.customer.email },
          items: order.items.map((item) => ({ id: item.id, name: item.name, quantity: item.quantity })),
          codes: order.codes.map((code) => ({ id: code.id, status: code.status })),
          purchase: order.purchase
            ? { status: order.purchase.status, externalReference: order.purchase.externalReference }
            : null,
          inspections: order.inspections.map((inspection) => ({
            id: inspection.id,
            status: inspection.status,
            rejectionReason: inspection.rejectionReason,
          })),
          approvals: order.approvals.map((approval) => ({ stage: approval.stage, status: approval.status })),
          deliveries: order.deliveries.map((delivery) => ({
            id: delivery.id,
            status: delivery.status,
            recipient: delivery.recipient,
          })),
          emails: order.emails.map((email) => ({
            id: email.id,
            status: email.status,
            codeCount: email.codeCount,
          })),
        }))}
      />
      <QualityInspectionList inspections={inspections} />
    </div>
  );
}
