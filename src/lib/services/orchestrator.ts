/**
 * The agent orchestrator.
 *
 * The orchestrator decides which employee should work on which task, and it
 * routes work to the right department based on what the order actually
 * needs.
 *
 * Two rules govern it:
 *
 *   1. **It never approves, purchases or delivers.** Tasks that would
 *      prepare a purchase or a delivery are blocked before any model call.
 *      The administrator performs those actions.
 *
 *   2. **It never fabricates.** If a task cannot be completed because a
 *      human must act, it says so and leaves the task blocked rather than
 *      inventing a result.
 */

import { employeeDisplayName } from "@/lib/employees/display-name";
import { prisma } from "@/lib/prisma";
import { writeAuditLog } from "@/lib/audit";
import { logger } from "@/lib/logger";
import { callModel, readAiSettings, type ModelResponse } from "@/lib/services/ai-service";
import { isProduction, isStaging, isStagingRealIntegrationsEnabled } from "@/lib/environment";
import {
  startTask,
  completeTask,
  pendingTasks,
  routeKindFor,
  isHumanOnlyTaskKind,
  blockRestrictedTask,
  recordAdvisoryResult,
  type TaskKind,
} from "@/lib/services/task-service";
import { REVIEW_ORDER_ROLE } from "@/lib/workflow/task-routing";

/**
 * Which employee's role handles which kind of task.
 */
export const ROLE_FOR_KIND: Record<TaskKind, string> = {
  review_order: REVIEW_ORDER_ROLE,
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
  ceo: `You are Naif, the Chief Executive Officer of NAX AI AGENT COMPANY.
Your responsibilities: coordinate the team, review company-wide status, and summarise what needs the administrator's attention.
You never approve a payment, authorise a purchase, or release a delivery. You plan and advise.`,
  customer_operations: `You are Afnan, the Customer Operations Manager.
Your responsibilities: receive customer orders, confirm the order details and the delivery destination, and keep the customer informed.
You never approve a payment, authorise a purchase, or release a delivery.`,
  supplier_research: `You are Yasser, the Supplier Research Specialist.
Your responsibilities: research supplier products, record the price and stock you actually observe, and flag price changes.
You never invent a product, a price or a stock state. If you have not observed something, say so.`,
  purchasing: `You are Salem, the Purchasing and Payment Specialist.
Your responsibilities: prepare purchase requests with the correct cost, quantity and expected margin, and record the supplier's order reference after an authorised purchase.
You never make a purchase without explicit administrator authorisation, and you never retry a payment whose outcome you do not know.`,
  quality_assurance: `You are Azzouz, the Quality Assurance and Risk Officer.
Your responsibilities: check the product, the order, the code completeness, duplicates, the purchase evidence, the activation instructions and the destination.
You can and must reject a product that fails any check. A rejected product cannot be delivered.`,
  digital_delivery: `You are Mohammed, the Digital Delivery Specialist.
Your responsibilities: retrieve the activation code from the authorised purchase result and prepare the delivery email.
You never deliver before the administrator has authorised it, and you never invent an activation code.`,
  finance: `You are Khaled, the Finance and Accounting Officer.
Your responsibilities: reconcile bank transactions against payments, track verified income, supplier costs and fees, and report profit from actual records.
You never treat a screenshot or a customer claim as proof of payment, and you never fabricate a financial figure.`,
};

/**
 * The result of one orchestrator pass.
 */
export interface OrchestratorRun {
  /** The number of tasks that received advisory model output. */
  dispatched: number;
  /** Advisory results recorded. No business action was taken. */
  advisory: number;
  /** The number of tasks that were blocked before execution. */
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
    status: "advisory" | "blocked" | "failed";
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

  // Hard guard: Orchestrator runs in Production or Staging environment.
  // In Staging, it runs in demo mode by default unless NAX_ENABLE_STAGING_INTEGRATIONS=true.
  if (!isProduction() && !isStaging()) {
    return {
      dispatched: 0,
      advisory: 0,
      blocked: 0,
      demoMode: true,
      summary:
        "The orchestrator only runs in Production or Staging environment. Current environment is not Production or Staging.",
      outcomes: [],
    };
  }

  if (!settings.orchestratorEnabled) {
    return {
      dispatched: 0,
      advisory: 0,
      blocked: 0,
      demoMode: settings.demoMode,
      summary:
        "The orchestrator is disabled. Enable it in Settings → AI to let the agents dispatch queued work.",
      outcomes: [],
    };
  }

  // In Staging without real integrations, force demo mode
  const forceDemoMode = isStaging() && !isStagingRealIntegrationsEnabled();
  const effectiveDemoMode = forceDemoMode || settings.demoMode;

  const tasks = await pendingTasks(10);

  if (tasks.length === 0) {
    return {
      dispatched: 0,
      advisory: 0,
      blocked: 0,
      demoMode: settings.demoMode,
      summary: "The queue is empty. There is nothing for the agents to do.",
      outcomes: [],
    };
  }

  const outcomes: OrchestratorRun["outcomes"] = [];
  let advisory = 0;
  let blocked = 0;
  let failed = 0;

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

    if (isHumanOnlyTaskKind(kind)) {
      const reason =
        "This task is reserved for a human administrator. The agent did not start it.";
      await blockRestrictedTask(task.id, {
        reason,
        employeeId: employee?.id ?? null,
      });
      blocked += 1;
      outcomes.push({
        taskId: task.id,
        title: task.title,
        employee: employee
          ? employeeDisplayName(employee.role, "en", employee.name)
          : "(none)",
        status: "blocked",
        detail: reason,
      });
      continue;
    }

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

    const displayName = employeeDisplayName(employee.role, "en", employee.name);

    await writeAuditLog({
      entityType: "Task",
      entityId: task.id,
      orderId: task.orderId,
      action: "task.execution_started",
      actorId: employee.id,
      detail: { kind, executionMode: effectiveDemoMode ? "demo" : "live" },
    });
    const system =
      SYSTEM_PROMPTS[employee.role] ??
      `You are ${displayName}, an AI employee of NAX AI AGENT COMPANY.`;

    const response = await callModel({
      system,
      prompt: buildPrompt(task, kind),
      agentName: displayName,
    });

    if (response.executionStatus !== "succeeded") {
      failed += 1;
      await writeExecutionAudit(task, employee.id, response);
      outcomes.push({
        taskId: task.id,
        title: task.title,
        employee: displayName,
        status: "failed",
        detail: `The model call failed: ${response.error ?? "unknown provider failure"}`,
      });
      await completeTask(task.id, {
        result: JSON.stringify({
          outcome: "provider_failure",
          businessActionTaken: false,
          executionMode: response.executionMode,
          provider: response.provider,
          model: response.model,
          providerContacted: response.providerContacted,
          executionStatus: response.executionStatus,
          error: response.error ?? "unknown provider failure",
        }),
        failed: true,
      });
      continue;
    }

    await writeExecutionAudit(task, employee.id, response);
    await recordAdvisoryResult(task.id, {
      output: response.text,
      executionMode: response.executionMode,
      provider: response.provider,
      model: response.model,
      providerContacted: response.providerContacted,
      kind,
      agent: displayName,
    });

    advisory += 1;
    outcomes.push({
      taskId: task.id,
      title: task.title,
      employee: displayName,
      status: "advisory",
      detail: response.demoMode
        ? "DEMO MODE advisory output. No business action was taken."
        : "Live advisory output. No business action was taken.",
    });
  }

  const summary = [
    `Recorded advisory output for ${advisory} task${advisory === 1 ? "" : "s"}`,
    blocked > 0 ? `, ${blocked} blocked` : "",
    failed > 0 ? `, ${failed} failed` : "",
    effectiveDemoMode ? " (DEMO MODE)" : "",
    ". No business action was taken.",
  ].join("");

  await writeAuditLog({
    entityType: "Orchestrator",
    entityId: "orchestrator",
    action: "agents.orchestrator_run",
    actorId: null,
    detail: { advisory, blocked, failed, demoMode: effectiveDemoMode },
  });

  logger.info("Orchestrator pass complete", { advisory, blocked, failed });

  return {
    dispatched: advisory,
    advisory,
    blocked,
    demoMode: effectiveDemoMode,
    summary,
    outcomes,
  };
}

async function writeExecutionAudit(
  task: { id: string; orderId: string | null },
  employeeId: string,
  response: ModelResponse,
) {
  const action =
    response.executionStatus === "timed_out"
      ? "task.execution_timeout"
      : response.executionStatus === "failed"
        ? "task.provider_failed"
        : response.executionMode === "demo"
          ? "task.demo_execution"
          : "task.live_execution";

  await writeAuditLog({
    entityType: "Task",
    entityId: task.id,
    orderId: task.orderId,
    action,
    actorId: employeeId,
    detail: {
      executionMode: response.executionMode,
      provider: response.provider,
      model: response.model,
      providerContacted: response.providerContacted,
      executionStatus: response.executionStatus,
      attempts: response.attempts,
    },
  });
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
