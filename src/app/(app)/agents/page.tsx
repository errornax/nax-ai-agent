import { employeeDisplayName } from "@/lib/employees/display-name";
import { prisma } from "@/lib/prisma";
import { getCopy } from "@/lib/i18n/copy";
import { requirePermission } from "@/modules/auth/guards";
import { PageHeader } from "@/components/layout/PageHeader";
import { AgentsConsole } from "@/components/agents/AgentsConsole";
import { TaskQueueTable } from "@/components/agents/TaskQueueTable";
import { AgentMessageFeed } from "@/components/agents/AgentMessageFeed";
import { readAiSettings } from "@/lib/services/ai-service";
import { listTasks } from "@/lib/services/task-service";
import { listMessages } from "@/lib/services/messaging-service";

export const dynamic = "force-dynamic";

/**
 * The AI employee system.
 *
 * The agent roster, the task queue and the real message log. Every number
 * and every message comes from the database.
 */
export default async function AgentsPage() {
  await requirePermission("agents.view");
  const { locale, t } = await getCopy();

  const [employees, tasks, messages, settings] = await Promise.all([
    prisma.employee.findMany({
      orderBy: { role: "asc" },
      include: {
        tasks: { select: { id: true } },
        messagesSent: { select: { id: true } },
      },
    }),
    listTasks(40),
    listMessages(40),
    readAiSettings(),
  ]);

  const agents = employees.map((employee) => ({
    id: employee.id,
    name: employeeDisplayName(employee.role, locale, employee.name),
    role: employee.role,
    title: employee.title,
    agentStatus: employee.agentStatus,
    currentTask: employee.currentTask,
    taskCount: employee.tasks.length,
    messageCount: employee.messagesSent.length,
  }));

  const taskRows = tasks.map((task) => ({
    id: task.id,
    title: task.title,
    status: task.status,
    priority: task.priority,
    employee: task.employee
      ? employeeDisplayName(task.employee.role, locale, task.employee.name)
      : null,
    orderReference: task.order?.reference ?? null,
    createdAt: task.createdAt.toISOString(),
    completedAt: task.completedAt?.toISOString() ?? null,
  }));

  const messageRows = messages.map((message) => ({
    id: message.id,
    sender: employeeDisplayName(message.sender.role, locale, message.sender.name),
    senderRole: message.sender.role,
    recipient: message.recipient
      ? employeeDisplayName(message.recipient.role, locale, message.recipient.name)
      : message.recipientKind === "broadcast"
        ? "Everyone"
        : "—",
    kind: message.kind,
    body: message.body,
    orderReference: message.order?.reference ?? null,
    createdAt: message.createdAt.toISOString(),
  }));

  return (
    <div>
      <PageHeader
        title={t("page.agents.title")}
        description={t("page.agents.subtitle")}
        breadcrumbs={[{ label: t("nav.agents") }]}
        actions={
          <span className="nexus-badge text-[var(--nx-text-muted)]">
            {agents.length} agents · {tasks.length} recent tasks
          </span>
        }
      />

      <div className="space-y-4">
        <AgentsConsole
          agents={agents}
          demoMode={settings.demoMode}
          orchestratorEnabled={settings.orchestratorEnabled}
        />

        <TaskQueueTable tasks={taskRows} />

        <AgentMessageFeed messages={messageRows} />
      </div>
    </div>
  );
}
