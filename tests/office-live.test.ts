/**
 * Office metrics, the read-only snapshot, and the refresh loop.
 *
 * Order rows use the statuses the state machine persists. The isolated
 * test database is cleaned up before the file finishes.
 */

import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
import { prisma } from "@/lib/prisma";
import { middleware } from "@/middleware";
import {
  CANCELLED_ORDER_STATUS,
  COMPLETED_ORDER_STATUSES,
  isPersistedOrderStatus,
  loadOfficeEmployees,
  loadOfficeMetrics,
} from "@/lib/office/data";
import { createOfficeShellState, officeShellReducer } from "@/lib/office/live-state";
import { createOfficePoller } from "@/lib/office/poll";
import { isOfficeSnapshot, type OfficeSnapshot } from "@/lib/office/snapshot";
import { ORDER_STATUSES } from "@/lib/workflow/order-state-machine";
import {
  createSessionToken,
  SESSION_COOKIE_NAME,
} from "@/modules/auth/session";
import type { OfficeEmployee, OfficeMetrics } from "@/lib/types";

const cookieJar: Array<{ name: string; value: string }> = [];
const MARKER = "office-live";

vi.mock("next/headers", () => ({
  cookies: async () => ({
    get: (name: string) => {
      const found = cookieJar.find((entry) => entry.name === name);
      return found ? { name, value: found.value } : undefined;
    },
    set: () => undefined,
    delete: () => undefined,
  }),
}));

vi.mock("next/navigation", () => ({
  redirect: (path: string) => {
    throw new Error(`REDIRECT:${path}`);
  },
}));

const { GET: officeSnapshot } = await import("@/app/api/office/snapshot/route");

function metrics(overrides: Partial<OfficeMetrics> = {}): OfficeMetrics {
  return {
    totalOrders: 0,
    totalCustomers: 0,
    completedOrders: 0,
    pendingOrders: 0,
    totalEmployees: 7,
    pendingTasks: 0,
    activeTasks: 0,
    completedTasks: 0,
    pendingApprovals: 0,
    approvedApprovals: 0,
    rejectedApprovals: 0,
    openRiskAlerts: 0,
    pendingQualityReviews: 0,
    verifiedRevenue: "0.00",
    outstandingRevenue: "0.00",
    currency: "SAR",
    completedDeliveries: 0,
    unreadAlerts: 0,
    ...overrides,
  };
}

function employee(id: string, name: string): OfficeEmployee {
  return { id, name, role: "ceo" } as OfficeEmployee;
}

function snapshot(overrides: Partial<OfficeSnapshot> = {}): OfficeSnapshot {
  return {
    generatedAt: "2026-11-28T12:00:00.000Z",
    employees: [employee("emp-1", "Naif")],
    metrics: metrics({ totalOrders: 4, completedOrders: 2, pendingOrders: 1 }),
    tasks: [],
    activity: [],
    ...overrides,
  };
}

function fakeClock() {
  let now = 0;
  let nextId = 1;
  const timers: Array<{ id: number; at: number; fn: () => void }> = [];

  return {
    setTimer(fn: () => void, delayMs: number) {
      const id = nextId;
      nextId += 1;
      timers.push({ id, at: now + delayMs, fn });
      return id as unknown as ReturnType<typeof setTimeout>;
    },
    clearTimer(handle: ReturnType<typeof setTimeout>) {
      const index = timers.findIndex((timer) => timer.id === (handle as unknown as number));
      if (index >= 0) timers.splice(index, 1);
    },
    flushNext() {
      timers.sort((left, right) => left.at - right.at);
      const next = timers.shift();
      if (!next) return false;
      now = next.at;
      next.fn();
      return true;
    },
    pending() {
      return timers.length;
    },
    nextDelay() {
      const next = [...timers].sort((left, right) => left.at - right.at)[0];
      return next ? next.at - now : null;
    },
  };
}

async function signIn(): Promise<void> {
  const role = await prisma.role.upsert({
    where: { name: "READ_ONLY" },
    update: {},
    create: { name: "READ_ONLY", description: "Read only", permissions: "" },
  });
  const user = await prisma.user.create({
    data: {
      email: `${MARKER}-${Date.now()}@office-live-test.invalid`,
      name: "Office Reader",
      passwordHash: "not-used",
      roleId: role.id,
      active: true,
    },
  });
  const sessionId = `sess-${MARKER}-${Date.now()}`;
  const token = await createSessionToken({
    userId: user.id,
    email: user.email,
    name: user.name,
    role: "READ_ONLY",
    sessionId,
  });
  await prisma.session.create({
    data: {
      id: sessionId,
      userId: user.id,
      expiresAt: new Date(Date.now() + 60 * 60 * 1000),
    },
  });
  cookieJar.length = 0;
  cookieJar.push({ name: SESSION_COOKIE_NAME, value: token });
}

describe("office order metrics", () => {
  it("counts the persisted completed and cancelled statuses", () => {
    expect(COMPLETED_ORDER_STATUSES).toEqual(["DELIVERED", "COMPLETED"]);
    expect(CANCELLED_ORDER_STATUS).toBe("CANCELLED");
    expect(COMPLETED_ORDER_STATUSES).not.toContain("delivered");
    expect(COMPLETED_ORDER_STATUSES).not.toContain("accounted");
    expect(CANCELLED_ORDER_STATUS).not.toBe("cancelled");

    for (const status of [...COMPLETED_ORDER_STATUSES, CANCELLED_ORDER_STATUS]) {
      expect(ORDER_STATUSES).toContain(status);
      expect(isPersistedOrderStatus(status)).toBe(true);
    }

    expect(isPersistedOrderStatus("delivered")).toBe(false);
    expect(isPersistedOrderStatus("accounted")).toBe(false);
    expect(isPersistedOrderStatus("cancelled")).toBe(false);
  });

  it("counts delivered and completed orders, and leaves cancelled orders out of pending", async () => {
    const suffix = `${Date.now()}`;
    const email = `${MARKER}-${suffix}@office-live-test.invalid`;
    const customer = await prisma.customer.create({
      data: { name: "Office Metric", email },
    });

    const persisted = ["DELIVERED", "COMPLETED", "CANCELLED", "NEW_ORDER", "REFUNDED"] as const;
    const before = await loadOfficeMetrics();

    try {
      for (const status of persisted) {
        await prisma.order.create({
          data: {
            reference: `${MARKER}-${suffix}-${status}`,
            customerId: customer.id,
            status,
            totalAmount: 25,
            currency: "SAR",
          },
        });
      }

      const after = await loadOfficeMetrics();
      expect(after.totalOrders - before.totalOrders).toBe(persisted.length);
      expect(after.completedOrders - before.completedOrders).toBe(2);
      expect(after.pendingOrders - before.pendingOrders).toBe(2);

      const cancelledDelta =
        after.totalOrders -
        before.totalOrders -
        (after.completedOrders - before.completedOrders) -
        (after.pendingOrders - before.pendingOrders);
      expect(cancelledDelta).toBe(1);

      await prisma.order.create({
        data: {
          reference: `${MARKER}-${suffix}-legacy-delivered`,
          customerId: customer.id,
          status: "delivered",
          totalAmount: 1,
          currency: "SAR",
        },
      });
      await prisma.order.create({
        data: {
          reference: `${MARKER}-${suffix}-legacy-cancelled`,
          customerId: customer.id,
          status: "cancelled",
          totalAmount: 1,
          currency: "SAR",
        },
      });

      const withLegacy = await loadOfficeMetrics();
      expect(withLegacy.completedOrders).toBe(after.completedOrders);
      expect(withLegacy.pendingOrders - after.pendingOrders).toBe(2);
      expect(withLegacy.totalOrders - after.totalOrders).toBe(2);
    } finally {
      await prisma.order.deleteMany({ where: { reference: { startsWith: `${MARKER}-${suffix}-` } } });
      await prisma.customer.delete({ where: { id: customer.id } });
    }
  });
});

describe("office snapshot", () => {
  beforeEach(() => {
    cookieJar.length = 0;
  });

  it("refuses an anonymous request", async () => {
    const response = await officeSnapshot();
    expect(response.status).toBe(401);
    expect(response.headers.get("Cache-Control")).toBe("no-store");
    const body = (await response.json()) as { error: string };
    expect(body.error).toMatch(/Authentication is required/);

    const gated = await middleware(new NextRequest("http://localhost:3000/api/office/snapshot"));
    expect(gated.status).toBe(401);
  });

  it("returns the office figures to a signed-in reader and withholds private fields", async () => {
    const suffix = `${Date.now()}`;
    const email = `${MARKER}-secret-${suffix}@office-live-test.invalid`;
    const secret = `office-live-secret-${suffix}`;
    const customer = await prisma.customer.create({
      data: { name: "Hidden Customer", email },
    });
    const order = await prisma.order.create({
      data: {
        reference: `${MARKER}-secret-${suffix}`,
        customerId: customer.id,
        status: "NEW_ORDER",
        totalAmount: 10,
        currency: "SAR",
        internalNotes: secret,
      },
    });
    const audit = await prisma.auditLog.create({
      data: {
        entityType: "Order",
        entityId: order.id,
        orderId: order.id,
        action: "office.snapshot.test",
        detail: JSON.stringify({ secret, email, activationCode: secret }),
      },
    });

    try {
      await signIn();
      const response = await officeSnapshot();
      expect(response.status).toBe(200);
      expect(response.headers.get("Cache-Control")).toBe("no-store");

      const body = (await response.json()) as OfficeSnapshot & Record<string, unknown>;
      expect(isOfficeSnapshot(body)).toBe(true);
      expect(body.generatedAt).toMatch(/^\d{4}-\d{2}-\d{2}T/);
      expect(body.employees.length).toBeGreaterThanOrEqual(7);
      expect(body.employees[0]).toEqual(
        expect.objectContaining({
          id: expect.any(String),
          name: expect.any(String),
          role: expect.any(String),
          agentStatus: expect.any(String),
        }),
      );
      expect(body.metrics.currency).toBe("SAR");
      expect(typeof body.metrics.completedOrders).toBe("number");
      expect(typeof body.metrics.pendingOrders).toBe("number");
      expect(typeof body.metrics.verifiedRevenue).toBe("string");
      expect(Array.isArray(body.tasks)).toBe(true);
      expect(body.activity.some((entry) => entry.action === "office.snapshot.test")).toBe(true);
      expect(body.activity[0]).not.toHaveProperty("detail");
      expect(body).not.toHaveProperty("payments");
      expect(body).not.toHaveProperty("customers");

      const text = JSON.stringify(body);
      expect(text).not.toContain(secret);
      expect(text).not.toContain(email);
      expect(text).not.toContain("internalNotes");
      expect(text).not.toContain("activationCode");
    } finally {
      await prisma.auditLog.delete({ where: { id: audit.id } });
      await prisma.order.delete({ where: { id: order.id } });
      await prisma.customer.delete({ where: { id: customer.id } });
    }
  });

  it("rejects a payload that carries a private field", () => {
    expect(isOfficeSnapshot(snapshot())).toBe(true);
    expect(isOfficeSnapshot({ ...snapshot(), email: "person@example.com" })).toBe(false);
    expect(
      isOfficeSnapshot({
        ...snapshot(),
        activity: [{ id: "a1", action: "order.created", actorName: null, createdAt: "", detail: {} }],
      }),
    ).toBe(false);
  });
});

describe("office task lifecycle snapshot", () => {
  it("reflects persisted assignment, execution, completion, failure, and reassignment data", async () => {
    const suffix = `${Date.now()}`;
    const employeeA = await prisma.employee.create({
      data: { name: "Workflow A", role: `office_test_a_${suffix}`, title: "Workflow test", agentStatus: "idle" },
    });
    const employeeB = await prisma.employee.create({
      data: { name: "Workflow B", role: `office_test_b_${suffix}`, title: "Workflow test", agentStatus: "idle" },
    });
    await prisma.workstation.create({
      data: { employeeId: employeeA.id, label: "Test desk A", x: 2, z: 1, rotationY: Math.PI },
    });
    await prisma.workstation.create({
      data: { employeeId: employeeB.id, label: "Test desk B", x: 4, z: 1, rotationY: Math.PI },
    });
    let task = await prisma.task.create({
      data: { title: `${MARKER} lifecycle`, employeeId: employeeA.id, status: "assigned", kind: "answer_question" },
    });

    try {
      let rows = await loadOfficeEmployees();
      expect(rows.find((row) => row.id === employeeA.id)).toEqual(
        expect.objectContaining({ presence: "assigned", atWork: true, taskStatus: "assigned", workX: 2 }),
      );

      task = await prisma.task.update({ where: { id: task.id }, data: { status: "in_progress", startedAt: new Date() } });
      rows = await loadOfficeEmployees();
      expect(rows.find((row) => row.id === employeeA.id)).toEqual(
        expect.objectContaining({ presence: "working", taskStatus: "in_progress" }),
      );

      task = await prisma.task.update({ where: { id: task.id }, data: { status: "completed", completedAt: new Date() } });
      rows = await loadOfficeEmployees();
      expect(rows.find((row) => row.id === employeeA.id)).toEqual(
        expect.objectContaining({ presence: "completed", atWork: false, lastCompletedAt: task.completedAt?.toISOString() }),
      );

      task = await prisma.task.update({
        where: { id: task.id },
        data: { employeeId: employeeB.id, status: "assigned", completedAt: null, startedAt: null, result: null },
      });
      rows = await loadOfficeEmployees();
      expect(rows.find((row) => row.id === employeeA.id)?.presence).toBe("idle");
      expect(rows.find((row) => row.id === employeeB.id)).toEqual(
        expect.objectContaining({ presence: "assigned", atWork: true, workX: 4 }),
      );

      task = await prisma.task.update({
        where: { id: task.id },
        data: { status: "failed", completedAt: new Date(), result: "Provider failed token=do-not-leak" },
      });
      await prisma.employee.update({ where: { id: employeeB.id }, data: { agentStatus: "error" } });
      rows = await loadOfficeEmployees();
      const failedEmployee = rows.find((row) => row.id === employeeB.id);
      expect(failedEmployee).toEqual(expect.objectContaining({ presence: "error", taskStatus: "failed" }));
      expect(failedEmployee?.failureDetail).toBe("Provider failed token=[redacted]");
    } finally {
      await prisma.task.delete({ where: { id: task.id } });
      await prisma.workstation.deleteMany({ where: { employeeId: { in: [employeeA.id, employeeB.id] } } });
      await prisma.employee.deleteMany({ where: { id: { in: [employeeA.id, employeeB.id] } } });
    }
  });
});

describe("office refresh", () => {
  it("polls on the configured interval, skips an overlapping request, and continues after an error", async () => {
    const clock = fakeClock();
    const calls: AbortSignal[] = [];
    const pending: { release: (() => void) | null } = { release: null };
    let failNext = false;
    const seen: string[] = [];
    let errors = 0;

    const poller = createOfficePoller({
      intervalMs: 4_000,
      setTimer: clock.setTimer,
      clearTimer: clock.clearTimer,
      fetchSnapshot: (signal) => {
        calls.push(signal);
        if (failNext) {
          failNext = false;
          return Promise.reject(new Error("offline"));
        }
        return new Promise((resolve) => {
          pending.release = () => resolve(snapshot({ generatedAt: `tick-${calls.length}` }));
        });
      },
      onSuccess: (next) => seen.push(next.generatedAt),
      onError: () => {
        errors += 1;
      },
    });

    poller.start();
    expect(clock.nextDelay()).toBe(4_000);
    expect(calls).toHaveLength(0);

    expect(clock.flushNext()).toBe(true);
    expect(calls).toHaveLength(1);

    expect(clock.flushNext()).toBe(true);
    expect(calls).toHaveLength(1);

    pending.release?.();
    await Promise.resolve();
    expect(seen).toEqual(["tick-1"]);

    failNext = true;
    expect(clock.flushNext()).toBe(true);
    await Promise.resolve();
    expect(errors).toBe(1);
    expect(seen).toEqual(["tick-1"]);
    expect(clock.pending()).toBe(1);
  });

  it("stops the timer and does not report an abort as a connection error", async () => {
    const clock = fakeClock();
    let errors = 0;
    let successes = 0;
    const pending: { signal: AbortSignal | null } = { signal: null };

    const poller = createOfficePoller({
      intervalMs: 1_000,
      setTimer: clock.setTimer,
      clearTimer: clock.clearTimer,
      fetchSnapshot: (active) => {
        pending.signal = active;
        return new Promise((_resolve, reject) => {
          active.addEventListener("abort", () => {
            const error = new Error("aborted");
            error.name = "AbortError";
            reject(error);
          });
        });
      },
      onSuccess: () => {
        successes += 1;
      },
      onError: () => {
        errors += 1;
      },
    });

    poller.start();
    expect(clock.flushNext()).toBe(true);
    expect(pending.signal?.aborted).toBe(false);

    poller.stop();
    expect(pending.signal?.aborted).toBe(true);
    expect(clock.pending()).toBe(0);
    await Promise.resolve();
    await Promise.resolve();
    expect(errors).toBe(0);
    expect(successes).toBe(0);
    expect(clock.flushNext()).toBe(false);
  });

  it("keeps the selected employee, department, camera mode and display mode when data refreshes", () => {
    let state = createOfficeShellState({
      employees: [employee("emp-1", "Naif")],
      metrics: metrics(),
      tasks: [],
      activity: [],
      updatedAt: "2026-11-28T09:00:00.000Z",
    });

    state = officeShellReducer(state, { type: "select-employee", employeeId: "emp-1" });
    state = officeShellReducer(state, { type: "focus-department", departmentId: "finance" });
    state = officeShellReducer(state, { type: "set-mode", mode: "walk" });
    state = officeShellReducer(state, { type: "set-view", view: "2d" });
    state = officeShellReducer(state, { type: "toggle-dashboard" });

    const interaction = state.interaction;
    const previousEmployees = state.data.employees;
    const next = officeShellReducer(state, {
      type: "snapshot",
      snapshot: snapshot({
        generatedAt: "2026-11-28T12:00:00.000Z",
        employees: [employee("emp-1", "Naif"), employee("emp-2", "Afnan")],
        metrics: metrics({ completedOrders: 3, pendingOrders: 4, totalOrders: 8 }),
      }),
    });

    expect(next.interaction).toBe(interaction);
    expect(next.interaction).toEqual({
      focusedDepartment: "finance",
      selectedEmployeeId: "emp-1",
      focusEmployeeId: null,
      mode: "walk",
      view: "2d",
      dashboardOpen: true,
    });
    expect(next.data.employees).not.toBe(previousEmployees);
    expect(next.data.employees).toHaveLength(2);
    expect(next.data.metrics.completedOrders).toBe(3);
    expect(next.data.updatedAt).toBe("2026-11-28T12:00:00.000Z");
    expect(next.data.connection).toBe("live");

    const failed = officeShellReducer(next, { type: "refresh-error" });
    expect(failed.interaction).toBe(interaction);
    expect(failed.data.employees).toBe(next.data.employees);
    expect(failed.data.metrics).toBe(next.data.metrics);
    expect(failed.data.updatedAt).toBe(next.data.updatedAt);
    expect(failed.data.connection).toBe("error");
  });
});

afterAll(async () => {
  await prisma.session.deleteMany({
    where: { user: { email: { endsWith: "@office-live-test.invalid" } } },
  });
  await prisma.user.deleteMany({ where: { email: { endsWith: "@office-live-test.invalid" } } });
  await prisma.order.deleteMany({ where: { reference: { startsWith: `${MARKER}-` } } });
  await prisma.customer.deleteMany({ where: { email: { endsWith: "@office-live-test.invalid" } } });
  await prisma.$disconnect();
});
