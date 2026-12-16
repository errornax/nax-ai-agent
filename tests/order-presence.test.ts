/**
 * Order intake presence and the walk it produces.
 *
 * These checks do not open a database.
 */

import { describe, expect, it } from "vitest";
import { DEPARTMENTS, desksFor, seatFor, standFor } from "@/lib/office/floor-plan";
import {
  settledPresence,
  shouldStandAtWorkstation,
} from "@/lib/office/presence";
import { stepTravel, type TravelFrame } from "@/lib/office/travel";
import { REVIEW_ORDER_ROLE } from "@/lib/workflow/task-routing";
import { ROLE_FOR_KIND } from "@/lib/services/orchestrator";

describe("order intake presence", () => {
  it("uses the customer-operations role already assigned to order review", () => {
    expect(REVIEW_ORDER_ROLE).toBe("customer_operations");
    expect(ROLE_FOR_KIND.review_order).toBe(REVIEW_ORDER_ROLE);
  });

  it("does not show working when no task is open", () => {
    expect(settledPresence({ agentStatus: "working", openTasks: [] })).toBe("idle");
    expect(shouldStandAtWorkstation("working", false)).toBe(false);
  });

  it("shows waiting while the order needs a human step", () => {
    expect(
      settledPresence({
        agentStatus: "idle",
        openTasks: [{ status: "assigned", orderStatus: "AWAITING_CUSTOMER_PAYMENT" }],
      }),
    ).toBe("waiting");
  });

  it("shows assigned before the work starts and working only while it is in progress", () => {
    expect(
      settledPresence({
        agentStatus: "idle",
        openTasks: [{ status: "assigned", orderStatus: "ORDER_VALIDATED" }],
      }),
    ).toBe("assigned");
    expect(
      settledPresence({
        agentStatus: "working",
        openTasks: [{ status: "in_progress", orderStatus: "SUPPLIER_CHECKING" }],
      }),
    ).toBe("working");
  });

  it("returns the employee to idle after the task is no longer open", () => {
    expect(settledPresence({ agentStatus: "idle", openTasks: [] })).toBe("idle");
    expect(shouldStandAtWorkstation("idle", false)).toBe(false);
  });

  it("walks inside the customer-operations room from the standing point to the chair", () => {
    const department = DEPARTMENTS.find((item) => item.role === "customer_operations");
    expect(department).toBeTruthy();
    const seat = seatFor(department!);
    const stand = standFor(department!);
    const desk = desksFor(department!)[0];
    expect(seat).toBeTruthy();
    expect(stand).toBeTruthy();
    expect(desk).toBeTruthy();

    const southWall = department!.z + department!.depth / 2;
    const northWall = department!.z - department!.depth / 2;
    expect(stand!.z).toBeGreaterThan(seat!.z + 0.4);
    expect(stand!.z).toBeLessThan(southWall - 0.4);
    expect(stand!.z).toBeGreaterThan(northWall);
    expect(seat!.z).toBeGreaterThan(desk!.z);
    expect(stand!.z).toBeGreaterThan(desk!.z);
    expect(stand!.x).toBeCloseTo(seat!.x);

    const body = {
      id: "reviewer",
      homeX: stand!.x,
      homeZ: stand!.z,
      workX: seat!.x,
      workZ: seat!.z,
      atWork: true,
      presence: "waiting" as const,
      rotationY: seat!.rotationY,
    };
    let frame: TravelFrame = {
      id: "reviewer",
      x: stand!.x,
      z: stand!.z,
      presence: "assigned" as const,
      progress: 0,
      rotationY: seat!.rotationY,
    };
    const seen = new Set<string>();
    for (let step = 0; step < 30; step += 1) {
      frame = stepTravel(frame, body, 0.1);
      seen.add(frame.presence);
      expect(frame.z).toBeGreaterThan(desk!.z);
      expect(frame.z).toBeLessThan(southWall);
    }

    expect(seen.has("moving")).toBe(true);
    expect(frame.presence).toBe("waiting");
    expect(frame.x).toBeCloseTo(seat!.x);
    expect(frame.z).toBeCloseTo(seat!.z);

    const home = stepTravel(
      frame,
      { ...body, atWork: false, presence: "idle" },
      5,
    );
    expect(home.presence).toBe("idle");
    expect(home.x).toBeCloseTo(stand!.x);
    expect(home.z).toBeCloseTo(stand!.z);
  });
});
