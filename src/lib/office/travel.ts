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
  /** Existing workstation orientation; home uses the same room-facing yaw. */
  rotationY: number;
}

export interface TravelFrame {
  id: string;
  x: number;
  z: number;
  presence: OfficePresence;
  progress: number;
  rotationY: number;
}

export function initialTravel(body: TravelBody): TravelFrame {
  return {
    id: body.id,
    // Start at the existing standing position. A first snapshot that already
    // contains an assignment must still produce a visible walk, not a snap.
    x: body.homeX,
    z: body.homeZ,
    presence: body.atWork ? "assigned" : body.presence,
    progress: body.atWork ? 0 : 1,
    rotationY: body.rotationY,
  };
}

function rotateToward(current: number, target: number, amount: number): number {
  const delta = Math.atan2(Math.sin(target - current), Math.cos(target - current));
  return current + delta * Math.min(1, Math.max(0, amount));
}

/**
 * Advance one character toward the target implied by the stored task.
 *
 * Employees begin from their standing point and walk to a changed target.
 * The displayed state is `assigned` at the first instant, `moving` along the
 * route, and the backend-derived settled state on arrival.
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
  const targetRotation = distance <= ARRIVAL_DISTANCE ? body.rotationY : Math.atan2(dx, dz);
  const rotationY = rotateToward(frame.rotationY, targetRotation, Math.max(0, dtSeconds) * 7);

  if (distance <= ARRIVAL_DISTANCE) {
    return {
      id: body.id,
      x: goalX,
      z: goalZ,
      presence: body.presence,
      progress: 1,
      rotationY: rotateToward(rotationY, body.rotationY, Math.max(0, dtSeconds) * 7),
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
      rotationY: rotateToward(rotationY, body.rotationY, Math.max(0, dtSeconds) * 7),
    };
  }
  const originX = body.atWork ? body.homeX : body.workX;
  const originZ = body.atWork ? body.homeZ : body.workZ;
  const span = Math.max(Math.hypot(goalX - originX, goalZ - originZ), distance);
  const progress = 1 - remaining / span;

  let presence: OfficePresence = "moving";
  if (progress <= 0.001 && body.presence === "assigned") presence = "assigned";

  return { id: body.id, x, z, presence, progress, rotationY };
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
