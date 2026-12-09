/**
 * Movement between an employee's standing point and their workstation.
 *
 * The walk is a reading of a stored target. It does not choose a destination
 * of its own, and it does not change the task.
 */

import type { OfficeActivity } from "@/lib/types";
import type { OfficePresence } from "@/lib/office/presence";

export const WALK_SPEED_METRES_PER_SECOND = 1.15;
const ARRIVAL_DISTANCE = 0.04;

export interface TravelBody {
  id: string;
  homeX: number;
  homeZ: number;
  workX: number;
  workZ: number;
  /** The stored task wants the employee at the workstation. */
  atWork: boolean;
  /** The settled presence, before travel changes it to `moving`. */
  presence: OfficePresence;
}

export interface TravelFrame {
  id: string;
  x: number;
  z: number;
  presence: OfficePresence;
  progress: number;
}

export function initialTravel(body: TravelBody): TravelFrame {
  return {
    id: body.id,
    x: body.atWork ? body.workX : body.homeX,
    z: body.atWork ? body.workZ : body.homeZ,
    presence: body.presence,
    progress: 1,
  };
}

/**
 * Advance one character toward the target implied by the stored task.
 *
 * A newly observed employee starts at that target. A later change of target
 * walks them there. The displayed state is `assigned` at the first instant of
 * a new assignment, `moving` along the way, and the settled state on arrival.
 */
export function stepTravel(
  frame: TravelFrame,
  body: TravelBody,
  dtSeconds: number,
  speed = WALK_SPEED_METRES_PER_SECOND,
): TravelFrame {
  const goalX = body.atWork ? body.workX : body.homeX;
  const goalZ = body.atWork ? body.workZ : body.homeZ;
  const dx = goalX - frame.x;
  const dz = goalZ - frame.z;
  const distance = Math.hypot(dx, dz);

  if (distance <= ARRIVAL_DISTANCE) {
    return {
      id: body.id,
      x: goalX,
      z: goalZ,
      presence: body.presence,
      progress: 1,
    };
  }

  const step = Math.min(distance, Math.max(0, speed) * Math.max(0, dtSeconds));
  const x = frame.x + (dx / distance) * step;
  const z = frame.z + (dz / distance) * step;
  const remaining = Math.hypot(goalX - x, goalZ - z);

  if (remaining <= ARRIVAL_DISTANCE) {
    return {
      id: body.id,
      x: goalX,
      z: goalZ,
      presence: body.presence,
      progress: 1,
    };
  }
  const originX = body.atWork ? body.homeX : body.workX;
  const originZ = body.atWork ? body.homeZ : body.workZ;
  const span = Math.max(Math.hypot(goalX - originX, goalZ - originZ), distance);
  const progress = 1 - remaining / span;

  let presence: OfficePresence = "moving";
  if (progress <= 0.001 && body.presence === "assigned") presence = "assigned";

  return { id: body.id, x, z, presence, progress };
}

/** The pose that matches a presented presence. Walking is chosen by the scene. */
export function activityForPresence(presence: OfficePresence): OfficeActivity {
  switch (presence) {
    case "working":
      return "working";
    case "waiting":
      return "waiting";
    default:
      return "idle";
  }
}
