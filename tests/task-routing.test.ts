/**
 * Integration tests for the task-kind persistence fix (D-10).
 *
 * Before the fix, a task's kind was never written to the database. The
 * orchestrator inferred it from the task's *title* with a set of keyword
 * rules, which meant a task could be handed to the wrong employee — a title
 * like "Check the payment method" would route to finance even when the task
 * was really about a supplier.
 *
 * The fix persists the kind on the task itself and routes on that.
 */

import { describe, it, expect, beforeAll, afterAll } from "vitest";
import { prisma } from "@/lib/prisma";
import {
  enqueueTask,
  pendingTasks,
  routeKindFor,
  isTaskKind,
  UNROUTED_TASK_KIND,
  TASK_KINDS,
  type TaskKind,
} from "@/lib/services/task-service";
import { ROLE_FOR_KIND } from "@/lib/services/orchestrator";

/**
 * Every kind, and the role that must handle it.
 *
 * This is the routing table the fix relies on. Each entry is checked
 * individually below, so a new kind without a route is caught.
 */
const EXPECTED_ROUTES: Record<TaskKind, string> = {
  review_order: "customer_operations",
  verify_payment: "finance",
  research_supplier_product: "supplier_research",
  prepare_purchase: "purchasing",
  inspect_product: "quality_assurance",
  prepare_delivery: "digital_delivery",
  reconcile_statement: "finance",
  answer_question: "ceo",
};

const taskIds: string[] = [];

async function removeTasks() {
  for (const id of taskIds) {
    await prisma.task.deleteMany({ where: { id } });
  }
  taskIds.length = 0;
}

describe("task kind persistence (D-10)", () => {
  beforeAll(async () => {
    // The seed creates one employee per role. Every routing category needs
    // its employee, or the orchestrator cannot route the task at all.
    const roles = Object.values(EXPECTED_ROUTES);
    for (const role of roles) {
      const employee = await prisma.employee.findFirst({ where: { role } });
      if (!employee) {
        throw new Error(`The test database needs an employee for the "${role}" role.`);
      }
    }
  });

  afterAll(async () => {
    await removeTasks();
    await prisma.$disconnect();
  });

  it("persists the kind on the task row", async () => {
    const task = await enqueueTask({
      title: "Persist this kind",
      kind: "verify_payment",
    });
    taskIds.push(task.id);

    // The kind must be on the task itself, not only in the audit trail.
    expect(task.kind).toBe("verify_payment");

    const stored = await prisma.task.findUnique({ where: { id: task.id } });
    expect(stored?.kind).toBe("verify_payment");
  });

  it("the kind survives a fresh read from the database", async () => {
    const task = await enqueueTask({
      title: "Read me back after a restart",
      kind: "prepare_delivery",
    });
    taskIds.push(task.id);

    // A separate query, standing in for a process that starts fresh.
    const stored = await prisma.task.findUnique({ where: { id: task.id } });
    expect(stored?.kind).toBe("prepare_delivery");
    expect(routeKindFor(stored!)).toBe("prepare_delivery");
  });

  it("routes on the persisted kind, not on the title", async () => {
    // A title that the old keyword heuristic would have read as a payment
    // task, but which is really a supplier-research task.
    const task = await enqueueTask({
      title: "Check the payment method accepted by the supplier",
      kind: "research_supplier_product",
    });
    taskIds.push(task.id);

    const stored = await prisma.task.findUnique({ where: { id: task.id } });
    expect(routeKindFor(stored!)).toBe("research_supplier_product");
    expect(ROLE_FOR_KIND[routeKindFor(stored!)]).toBe("supplier_research");
  });

  it("routes every employee category on its persisted kind", async () => {
    // One task per kind, each with a title that gives no hint at all, so
    // only the persisted kind can decide the route.
    for (const kind of TASK_KINDS) {
      const task = await enqueueTask({
        title: `Neutral title ${kind} ${Math.random().toString(36).slice(2)}`,
        kind,
      });
      taskIds.push(task.id);

      const stored = await prisma.task.findUnique({ where: { id: task.id } });
      expect(stored?.kind).toBe(kind);
      expect(routeKindFor(stored!)).toBe(kind);
      expect(ROLE_FOR_KIND[kind]).toBe(EXPECTED_ROUTES[kind]);
    }
  });

  it("every kind has a route to an employee role", async () => {
    for (const kind of TASK_KINDS) {
      expect(EXPECTED_ROUTES[kind]).toBeDefined();
      expect(ROLE_FOR_KIND[kind]).toBe(EXPECTED_ROUTES[kind]);

      // And that role must exist as an employee in the roster.
      const employee = await prisma.employee.findFirst({
        where: { role: ROLE_FOR_KIND[kind] },
      });
      expect(employee, `no employee for the ${kind} kind`).not.toBeNull();
    }
  });

  it("a task with no kind is not routed on its title", async () => {
    // A task created before the field existed. It must not be guessed at
    // from its title — even a title that names a specific department.
    const task = await prisma.task.create({
      data: { title: "Prepare the purchase for the supplier", kind: null },
    });
    taskIds.push(task.id);

    const stored = await prisma.task.findUnique({ where: { id: task.id } });
    expect(stored?.kind).toBeNull();

    // It falls back to the safe default, not to the purchasing agent.
    expect(routeKindFor(stored!)).toBe(UNROUTED_TASK_KIND);
    expect(ROLE_FOR_KIND[routeKindFor(stored!)]) .toBe("ceo");
  });

  it("a task with an unknown kind is not routed on a guess", async () => {
    // A kind from a future version of the application.
    const task = await prisma.task.create({
      data: { title: "A task from the future", kind: "negotiate_contract" },
    });
    taskIds.push(task.id);

    const stored = await prisma.task.findUnique({ where: { id: task.id } });
    expect(isTaskKind(stored?.kind)).toBe(false);
    expect(routeKindFor(stored!)).toBe(UNROUTED_TASK_KIND);
  });

  it("recognises every kind this application defines", () => {
    for (const kind of TASK_KINDS) {
      expect(isTaskKind(kind)).toBe(true);
    }
    expect(isTaskKind("negotiate_contract")).toBe(false);
    expect(isTaskKind(null)).toBe(false);
    expect(isTaskKind(undefined)).toBe(false);
    expect(isTaskKind(42)).toBe(false);
  });

  it("a queued task keeps its kind while it waits", async () => {
    const task = await enqueueTask({
      title: "Wait for me in the queue",
      kind: "inspect_product",
    });
    taskIds.push(task.id);

    const queued = await pendingTasks(50);
    const found = queued.find((entry) => entry.id === task.id);

    expect(found).toBeDefined();
    expect(found?.kind).toBe("inspect_product");
    expect(routeKindFor(found!)).toBe("inspect_product");
  });

  it("existing tasks are preserved when the column is added", async () => {
    // A task created before the migration existed. The migration added a
    // nullable column, so such a task survives with no kind.
    const legacy = await prisma.task.create({
      data: { title: "A task from before the migration", kind: null },
    });
    taskIds.push(legacy.id);

    const still = await prisma.task.findUnique({ where: { id: legacy.id } });
    expect(still).not.toBeNull();
    expect(still?.title).toBe("A task from before the migration");

    // And it is not silently given a kind it never had.
    expect(still?.kind).toBeNull();
  });
});
