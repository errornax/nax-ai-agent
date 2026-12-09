import { requireSession } from "@/modules/auth/guards";
import { OfficeShell } from "@/components/office/OfficeShell";
import { loadOfficeSnapshot } from "@/lib/office/data";
import { DEFAULT_OFFICE_POLL_INTERVAL_MS } from "@/lib/office/snapshot";

export const dynamic = "force-dynamic";

/**
 * The private company office.
 *
 * This page is outside the admin sidebar so the existing 3D scene can use
 * the viewport. The scene, employees, and snapshot are the ones already
 * used by the office. Middleware and requireSession keep it private.
 */
export default async function CompanyOfficePage() {
  await requireSession();

  const snapshot = await loadOfficeSnapshot();

  return (
    <OfficeShell
      employees={snapshot.employees}
      metrics={snapshot.metrics}
      tasks={snapshot.tasks}
      activity={snapshot.activity}
      initialUpdatedAt={snapshot.generatedAt}
      pollIntervalMs={DEFAULT_OFFICE_POLL_INTERVAL_MS}
    />
  );
}
