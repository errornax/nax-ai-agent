"use client";

import { useEffect, useRef, useState } from "react";
import { STATUS_COLORS, type OfficeEmployee } from "@/lib/types";
import { activityForPresence, initialTravel, stepTravel, type TravelFrame } from "@/lib/office/travel";

function travelBody(employee: OfficeEmployee) {
  return {
    id: employee.id,
    homeX: employee.homeX,
    homeZ: employee.homeZ,
    workX: employee.workX,
    workZ: employee.workZ,
    atWork: employee.atWork,
    presence: employee.presence,
    rotationY: employee.rotationY,
  };
}

function applyFrame(employee: OfficeEmployee, frame: TravelFrame): OfficeEmployee {
  return {
    ...employee,
    x: frame.x,
    z: frame.z,
    rotationY: frame.rotationY,
    presence: frame.presence,
    activity: activityForPresence(frame.presence),
    statusColor: STATUS_COLORS[frame.presence] ?? employee.statusColor,
  };
}

/**
 * Present employees at the position implied by their stored task.
 *
 * New characters begin at their existing standing position; assignments,
 * completion, cancellation, and reassignment move them toward stored targets.
 */
export function usePresentedEmployees(employees: OfficeEmployee[]): OfficeEmployee[] {
  const frames = useRef(new Map<string, TravelFrame>());
  const latest = useRef(employees);
  latest.current = employees;
  const [version, setVersion] = useState(0);

  useEffect(() => {
    let frameId = 0;
    let last = performance.now();
    let lastPublish = 0;

    const tick = (now: number) => {
      const dt = Math.min(0.05, (now - last) / 1000);
      last = now;
      const seen = new Set<string>();
      let moving = false;

      for (const employee of latest.current) {
        seen.add(employee.id);
        const body = travelBody(employee);
        const current = frames.current.get(employee.id) ?? initialTravel(body);
        const next = stepTravel(current, body, dt);
        if (next.presence === "moving" || Math.hypot(next.x - current.x, next.z - current.z) > 0.001) {
          moving = true;
        }
        frames.current.set(employee.id, next);
      }

      for (const id of frames.current.keys()) {
        if (!seen.has(id)) frames.current.delete(id);
      }

      if (moving && now - lastPublish >= 33) {
        lastPublish = now;
        setVersion((value) => value + 1);
      }
      frameId = window.requestAnimationFrame(tick);
    };

    frameId = window.requestAnimationFrame(tick);
    return () => window.cancelAnimationFrame(frameId);
  }, []);

  useEffect(() => {
    setVersion((value) => value + 1);
  }, [employees]);

  void version;

  return employees.map((employee) => {
    const frame = frames.current.get(employee.id) ?? initialTravel(travelBody(employee));
    return applyFrame(employee, frame);
  });
}
