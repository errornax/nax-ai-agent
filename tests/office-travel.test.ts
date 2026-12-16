import { describe, expect, it } from "vitest";
import { safeOfficeFailureDetail } from "@/lib/office/error-detail";
import { isRecentCompletion, settledPresence } from "@/lib/office/presence";
import { initialTravel, stepTravel, type TravelBody } from "@/lib/office/travel";

const employeeBody = (id: string, overrides: Partial<TravelBody> = {}): TravelBody => ({
  id,
  homeX: 0,
  homeZ: 0,
  workX: 2,
  workZ: 0,
  atWork: true,
  presence: "working",
  rotationY: Math.PI,
  ...overrides,
});

describe("office employee task presentation", () => {
  it("derives working, waiting, error, and recent completion from persisted task state", () => {
    expect(settledPresence({ agentStatus: "idle", openTasks: [{ status: "in_progress", orderStatus: null }] })).toBe("working");
    expect(settledPresence({ agentStatus: "idle", openTasks: [{ status: "blocked", orderStatus: null }] })).toBe("waiting");
    expect(settledPresence({ agentStatus: "error", openTasks: [] })).toBe("error");
    expect(settledPresence({ agentStatus: "idle", openTasks: [], lastCompletedAt: new Date(10_000), now: 12_000 })).toBe("completed");
    expect(settledPresence({ agentStatus: "idle", openTasks: [], lastCompletedAt: new Date(1_000), now: 12_000 })).toBe("idle");
  });

  it("starts at the standing point, walks smoothly, and turns toward the workstation", () => {
    const body = employeeBody("emp-a");
    let frame = initialTravel(body);
    expect(frame).toMatchObject({ x: 0, z: 0, presence: "assigned" });

    frame = stepTravel(frame, body, 0.5);
    expect(frame.x).toBeGreaterThan(0);
    expect(frame.x).toBeLessThan(body.workX);
    expect(frame.presence).toBe("moving");
    expect(frame.rotationY).toBeGreaterThan(0);
    expect(frame.rotationY).toBeLessThan(Math.PI);

    for (let index = 0; index < 30; index += 1) frame = stepTravel(frame, body, 0.1);
    expect(frame.x).toBe(body.workX);
    expect(frame.presence).toBe("working");
    expect(frame.rotationY).toBe(body.rotationY);
  });

  it("does not show working until the actual task state changes to in progress", () => {
    const body = employeeBody("emp-a", { presence: "assigned" });
    let frame = initialTravel(body);
    for (let index = 0; index < 30; index += 1) frame = stepTravel(frame, body, 0.1);
    expect(frame.presence).toBe("assigned");
    const executing = { ...body, presence: "working" as const };
    frame = stepTravel(frame, executing, 0.1);
    expect(frame.presence).toBe("working");
  });

  it("returns home after a real completion and returns home on cancellation", () => {
    const homeBody = employeeBody("emp-a", { atWork: false, presence: "completed" });
    let frame = { ...initialTravel(employeeBody("emp-a")), x: 2, progress: 1 };
    frame = stepTravel(frame, homeBody, 0.5);
    expect(frame.x).toBeLessThan(2);
    expect(frame.presence).toBe("moving");
    for (let index = 0; index < 30; index += 1) frame = stepTravel(frame, homeBody, 0.1);
    expect(frame.x).toBe(0);
    expect(frame.presence).toBe("completed");

    const cancelled = { ...homeBody, presence: "idle" as const };
    expect(stepTravel(frame, cancelled, 0.1).presence).toBe("idle");
  });

  it("keeps travel independent for dynamically registered employees", () => {
    const first = employeeBody("employee-registered-a", { workX: 1 });
    const second = employeeBody("employee-registered-b", { workX: 4 });
    let firstFrame = initialTravel(first);
    const secondFrame = initialTravel(second);
    for (let index = 0; index < 10; index += 1) firstFrame = stepTravel(firstFrame, first, 0.1);
    expect(firstFrame.x).toBe(first.workX);
    expect(secondFrame.x).toBe(second.homeX);
    const secondMoving = stepTravel(secondFrame, second, 0.25);
    expect(secondMoving.x).toBeCloseTo(0.2875);
    expect(firstFrame.id).not.toBe(secondFrame.id);
  });

  it("retains a redacted real task failure detail and bounds its size", () => {
    expect(safeOfficeFailureDetail("Request failed; token=abc123")).toBe("Request failed; token=[redacted]");
    expect(safeOfficeFailureDetail("Could not connect to postgresql://user:secret@host/db")).toContain("[database connection redacted]");
    expect(safeOfficeFailureDetail("x".repeat(600))).toHaveLength(500);
    expect(safeOfficeFailureDetail(null)).toBeNull();
  });

  it("expires the completed presentation from its persisted timestamp", () => {
    expect(isRecentCompletion(new Date(1_000), 5_000)).toBe(true);
    expect(isRecentCompletion(new Date(1_000), 7_000)).toBe(false);
    expect(isRecentCompletion(new Date(8_000), 7_000)).toBe(false);
  });
});
