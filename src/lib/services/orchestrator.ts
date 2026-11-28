/**
 * The agent orchestrator.
 *
 * The orchestrator decides which employee should work on which task, and it
 * routes work to the right department based on what the order actually
 * needs.
 *
 * Two rules govern it:
 *
 *   1. **It never approves, purchases or delivers.** It may prepare a
 *      purchase request or a delivery, but the administrator performs the
 *      action. The orchestrator's own status is recorded so this is visible.
 *
 *   2. **It never fabricates.** If a task cannot be completed because a
 *      human must act, it says so and leaves the task blocked rather than
 *      inventing a result.
 */

import { prisma } from "@/lib/prisma";
import { writeAuditLog } from "@/lib/audit";
import { logger } from "@/lib/logger";
import { callModel, readAiSettings } from "@/lib/services/ai-service";
import {
  enqueueTask,
  startTask,
  completeTask,
  pendingTasks,
  routeKindFor,
  type TaskKind,
} from "@/lib/services/task-service";

/**
 * Which employee's role handles which kind of task.
 */
export const ROLE_FOR_KIND: Record<TaskKind, string> = {
  review_order: "customer_operations",
  verify_payment: "finance",
  research_supplier_product: "supplier_research",
  prepare_purchase: "purchasing",
  inspect_product: "quality_assurance",
  prepare_delivery: "digital_delivery",
  reconcile_statement: "finance",
  answer_question: "ceo",
};

/**
 * The system prompt for each role. It states the employee's responsibilities
 * and the limits on their authority.
 */
const SYSTEM_PROMPTS: Record<string, string> = {
  ceo: `You are Alexander Morgan, the Chief Executive Officer of NEXUS AI Corporation.
Your responsibilities: coordinate the team, review company-wide status, and summarise what needs the administrator's attention.
You never approve a payment, authorise a purchase, or release a delivery. You plan and advise.`,
  customer_operations: `You are Sarah Mitchell, the Customer Operations Manager.
Your responsibilities: receive customer orders, confirm the order details and the delivery destination, and keep the customer informed.
You never approve a payment, authorise a purchase, or release a delivery.`,
  supplier_research: `You are Daniel Chen, the Supplier Research Specialist.
Your responsibilities: research supplier products, record the price and stock you actually observe, and flag price changes.
You never invent a product, a price or a stock state. If you have not observed something, say so.`,
  purchasing: `You are Michael Carter, the Purchasing and Payment Specialist.
Your responsibilities: prepare purchase requests with the correct cost, quantity and expected margin, and record the supplier's order reference after an authorised purchase.
You never make a purchase without explicit administrator authorisation, and you never retry a payment whose outcome you do not know.`,
  quality_assurance: `You are Sophia Anderson, the Quality Assurance and Risk Officer.
Your responsibilities: check the product, the order, the code completeness, duplicates, the purchase evidence, the activation instructions and the destination.
You can and must reject a product that fails any check. A rejected product cannot be delivered.`,
  digital_delivery: `You are Emma Williams, the Digital Delivery Specialist.
Your responsibilities: retrieve the activation code from the authorised purchase result and prepare the delivery email.
You never deliver before the administrator has authorised it, and you never invent an activation code.`,
  finance: `You are James Wilson, the Finance and Accounting Officer.
Your responsibilities: reconcile bank transactions against payments, track verified income, supplier costs and fees, and report profit from actual records.
You never treat a screenshot or a customer claim as proof of payment, and you never fabricate a financial figure.`,
};

/**
 * The result of one orchestrator pass.
 */
export interface OrchestratorRun {
  /** The number of tasks that were dispatched. */
  dispatched: number;
  /** The number of tasks that were blocked. */
  blocked: number;
  /** Whether the run used a real model. */
  demoMode: boolean;
  /** A human-readable summary of what happened. */
  summary: string;
  /** The individual outcomes. */
  outcomes: Array<{
    taskId: string;
    title: string;
    employee: string;
    status: "completed" | "blocked" | "failed";
    detail: string;
  }>;
}

/**
 * Run one pass of the orchestrator.
 *
 * It picks up the pending tasks, routes them to the right employee, asks the
 * model what the employee should do, and records the outcome. It refuses to
 * run at all when the orchestrator has not been enabled by the administrator.
 */
export async function runOrchestrator(): Promise<OrchestratorRun> {
  const settings = await readAiSettings();

  if (!settings.orchestratorEnabled) {
    return {
      dispatched: 0,
      blocked: 0,
      demoMode: settings.demoMode,
      summary:
        "The orchestrator is disabled. Enable it in Settings → AI to let the agents dispatch queued work.",
      outcomes: [],
    };
  }

  const tasks = await pendingTasks(10);

  if (tasks.length === 0) {
    return {
      dispatched: 0,
      blocked: 0,
      demoMode: settings.demoMode,
      summary: "The queue is empty. There is nothing for the agents to do.",
      outcomes: [],
    };
  }

  const outcomes: OrchestratorRun["outcomes"] = [];
  let dispatched = 0;
  let blocked = 0;

  for (const task of tasks) {
    // The task's persisted kind decides who does the work. The title is
    // never used to infer the kind: a title is prose, and guessing from it
    // could route a purchase task to the wrong employee.
    const kind = routeKindFor(task);
    const role = ROLE_FOR_KIND[kind];
    const employee = await prisma.employee.findFirst({
      where: { role },
      select: { id: true, name: true, role: true },
    });

    if (!employee) {
      blocked += 1;
      outcomes.push({
        taskId: task.id,
        title: task.title,
        employee: "(none)",
        status: "blocked",
        detail: `No employee is registered for the ${role} role.`,
      });
      await completeTask(task.id, {
        result: `Blocked: no employee holds the ${role} role.`,
        failed: true,
      });
      continue;
    }

    await startTask(task.id, employee.id);

    const system =
      SYSTEM_PROMPTS[employee.role] ??
      `You are ${employee.name}, an AI employee of NEXUS AI Corporation.`;

    const response = await callModel({
      system,
      prompt: buildPrompt(task, kind),
      agentName: employee.name,
    });

    if (response.error) {
      blocked += 1;
      outcomes.push({
        taskId: task.id,
        title: task.title,
        employee: employee.name,
        status: "failed",
        detail: `The model call failed: ${response.error}`,
      });
      await completeTask(task.id, {
        result: `The model call failed: ${response.error}`,
        failed: true,
      });
      continue;
    }

    // The agent's output is recorded as the task's result. It is a
    // recommendation, not an action: nothing in the workflow moved because
    // of it.
    await completeTask(task.id, {
      result: JSON.stringify({
        kind,
        agent: employee.name,
        demoMode: response.demoMode,
        output: response.text,
        authority: "advisory — no business action was taken",
      }),
    });

    dispatched += 1;
    outcomes.push({
      taskId: task.id,
      title: task.title,
      employee: employee.name,
      status: "completed",
      detail: response.demoMode
        ? "Prepared in DEMO MODE. No business action was taken."
        : "Prepared. No business action was taken — the administrator still decides.",
    });
  }

  const summary = [
    `Dispatched ${dispatched} task${dispatched === 1 ? "" : "s"}`,
    blocked > 0 ? `, ${blocked} blocked` : "",
    settings.demoMode ? " (DEMO MODE)" : "",
    ".",
  ].join("");

  await writeAuditLog({
    entityType: "Orchestrator",
    entityId: "orchestrator",
    action: "agents.orchestrator_run",
    actorId: null,
    detail: { dispatched, blocked, demoMode: settings.demoMode },
  });

  logger.info("Orchestrator pass complete", { dispatched, blocked });

  return { dispatched, blocked, demoMode: settings.demoMode, summary, outcomes };
}

/**
 * Build the prompt for a task.
 */
function buildPrompt(
  task: { title: string; description: string | null; orderId: string | null },
  kind: TaskKind,
): string {
  const lines = [`Task: ${task.title}`];

  if (task.description) lines.push(`Details: ${task.description}`);
  if (task.orderId) lines.push(`Order reference id: ${task.orderId}`);
  lines.push(`Task kind: ${kind}`);
  lines.push("");
  lines.push("What should be done, and what does the administrator need to decide?");

  return lines.join("\n");
}
