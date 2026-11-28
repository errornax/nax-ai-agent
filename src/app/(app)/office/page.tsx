import { prisma } from "@/lib/prisma";
import { requireSession } from "@/modules/auth/guards";
import { PageHeader } from "@/components/layout/PageHeader";
import { OfficeShell } from "@/components/office/OfficeShell";
import { ROLE_COLORS, type AgentStatus, type OfficeEmployee } from "@/lib/types";
import { parseAvatar } from "@/lib/office/avatar";
import { DEPARTMENTS } from "@/lib/office/floor-plan";

export const dynamic = "force-dynamic";

/** The colour used for each agent status. */
const STATUS_COLORS: Record<AgentStatus, string> = {
  idle: "#94a3b8",
  working: "#22c55e",
  waiting: "#f59e0b",
  offline: "#64748b",
  error: "#ef4444",
};

/**
 * The virtual office.
 *
 * Every figure in the scene is a real employee from the database, standing at
 * their real workstation, animating according to their real agent status. No
 * character, movement or task in this scene is invented.
 */
export default async function OfficePage() {
  await requireSession();

  const employees = await prisma.employee.findMany({
    include: { workstations: { take: 1 } },
    orderBy: { role: "asc" },
  });

  const viewEmployees: OfficeEmployee[] = employees.map((employee) => {
    const avatar = parseAvatar(employee.avatar);
    const workstation = employee.workstations[0];

    // The workstation's own coordinates win; the department centre is the
    // fallback for an employee who has no workstation yet.
    const department = DEPARTMENTS.find((item) => item.role === employee.role);

    const status = (employee.agentStatus ?? "offline") as AgentStatus;

    return {
      id: employee.id,
      name: employee.name,
      role: employee.role,
      title: employee.title,
      agentStatus: status,
      currentTask: employee.currentTask,
      accentColor: ROLE_COLORS[employee.role] ?? avatar.accent,
      statusColor: STATUS_COLORS[status] ?? STATUS_COLORS.offline,
      avatar: {
        skin: avatar.skin,
        suit: avatar.suit,
        hair: avatar.hair,
        height: avatar.height,
      },
      x: workstation?.x ?? department?.x ?? 0,
      z: workstation?.z ?? department?.z ?? 0,
      rotationY: workstation?.rotationY ?? 0,
      workstationLabel: workstation?.label ?? department?.label ?? "Unassigned",
    };
  });

  return (
    <div>
      <PageHeader
        title="Virtual Office"
        description="Walk through the company and see the real agents at work."
        breadcrumbs={[{ label: "Office" }]}
        actions={
          <span className="nexus-badge text-[var(--nx-text-muted)]">
            {viewEmployees.length} employees
          </span>
        }
      />

      <OfficeShell employees={viewEmployees} />
    </div>
  );
}
