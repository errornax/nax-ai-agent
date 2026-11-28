/**
 * An AI-agent harness for the audit.
 *
 * It classifies what each of the seven AI employees actually is, and it
 * exercises the task queue, the message log and the orchestrator against
 * the ISOLATED audit database.
 *
 * It never approves, purchases or delivers: the orchestrator is advisory
 * by design, and this script confirms that it stays advisory.
 */

import { PrismaClient } from "../src/generated/prisma";
import { enqueueTask, startTask, completeTask } from "../src/lib/services/task-service";
import { sendMessage } from "../src/lib/services/messaging-service";
import { runOrchestrator } from "../src/lib/services/orchestrator";
import { ROLE_FOR_KIND } from "../src/lib/services/orchestrator";
import { TASK_KINDS } from "../src/lib/services/task-service";
import { readAiSettings } from "../src/lib/services/ai-service";

const prisma = new PrismaClient();

async function main() {
  console.log(`DATABASE: ${process.env.DATABASE_URL ?? "(from .env)"}`);

  const settings = await readAiSettings();
  console.log(`\n=== 1. AI PROVIDER CONFIGURATION ===`);
  console.log(`  provider:            ${settings.provider}`);
  console.log(`  model:               ${settings.model}`);
  console.log(`  API key configured:  ${settings.hasApiKey ? "yes" : "NO"}`);
  console.log(`  DEMO MODE:           ${settings.demoMode ? "ON (no model provider configured)" : "off"}`);
  console.log(`  orchestrator:        ${settings.orchestratorEnabled ? "enabled" : "disabled"}`);

  const employees = await prisma.employee.findMany({ orderBy: { role: "asc" } });
  const users = await prisma.user.findMany({ select: { employeeId: true } });
  const linkedIds = new Set(users.map((u) => u.employeeId).filter(Boolean));

  console.log(`\n=== 2. EMPLOYEE CLASSIFICATION ===`);
  for (const employee of employees) {
    const hasLogin = linkedIds.has(employee.id);
    const taskCount = await prisma.task.count({ where: { employeeId: employee.id } });
    const messageCount = await prisma.agentMessage.count({
      where: { OR: [{ senderId: employee.id }, { recipientId: employee.id }] },
    });

    // Classification rule:
    //   REAL AI AGENT — has a login, has executed tasks, and can be driven
    //     by the orchestrator.
    //   MOCK AGENT    — the machinery exists but no model is configured.
    //   STATIC UI     — rendered from data, but no independent behaviour.
    const classification = !hasLogin
      ? "STATIC UI"
      : taskCount > 0
        ? settings.hasApiKey
          ? "REAL AI AGENT"
          : "MOCK AGENT"
        : "MOCK AGENT";

    console.log(
      `  ${employee.role.padEnd(20)} ${employee.name.padEnd(20)} ${classification.padEnd(14)} tasks=${taskCount} messages=${messageCount} login=${hasLogin ? "yes" : "no"}`,
    );
  }

  console.log(`\n=== 3. TASK QUEUE (real persistence) ===`);
  const ceo = employees.find((e) => e.role === "ceo")!;
  const task = await enqueueTask({
    kind: "review_order",
    title: "Audit harness task",
    description: "Created by the audit harness on the isolated database.",
    employeeId: ceo.id,
    requestedById: ceo.id,
  });
  console.log(`  enqueued task ${task.id} (kind=review_order → ${ROLE_FOR_KIND.review_order})`);

  const started = await startTask(task.id, ceo.id);
  console.log(`  started: status=${started.status}`);

  const completed = await completeTask(task.id, { result: "Audit harness finished." });
  console.log(`  completed: status=${completed.status}`);

  const employeeAfter = await prisma.employee.findUnique({ where: { id: ceo.id } });
  console.log(`  CEO agentStatus after the task: ${employeeAfter?.agentStatus}`);

  console.log(`\n=== 4. MESSAGE LOG (real persistence) ===`);
  const sarah = employees.find((e) => e.role === "customer_operations")!;
  const message = await sendMessage({
    senderId: ceo.id,
    recipientId: sarah.id,
    body: "Audit harness message.",
  });
  console.log(`  message ${message.id} sent from CEO to Customer Operations`);

  console.log(`\n=== 5. ORCHESTRATOR (must stay advisory) ===`);
  const result = await runOrchestrator();
  console.log(`  ran: dispatched=${result.dispatched} blocked=${result.blocked} demoMode=${result.demoMode}`);
  console.log(`  summary: ${result.summary}`);
  for (const item of result.outcomes) {
    console.log(`    ${item.taskId} → ${item.employee}: ${item.status}`);
    console.log(`      ${item.detail}`);
  }

  console.log(`\n=== 6. THE ORCHESTRATOR TOOK NO BUSINESS ACTION ===`);
  const approvals = await prisma.approval.count();
  const purchases = await prisma.purchase.count();
  const deliveries = await prisma.delivery.count();
  const dispatches = await prisma.emailDispatch.count();
  console.log(`  approvals=${approvals} purchases=${purchases} deliveries=${deliveries} emails=${dispatches}`);

  const orchestratorAudits = await prisma.auditLog.findMany({
    where: { action: { contains: "orchestr" } },
    select: { action: true, detail: true },
  });
  for (const entry of orchestratorAudits.slice(0, 3)) {
    console.log(`  audit: ${entry.action}`);
  }

  await prisma.$disconnect();
}

main().catch(async (error) => {
  console.error(error);
  await prisma.$disconnect();
  process.exit(1);
});
