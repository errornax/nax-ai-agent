"use client";

import { useEffect, useState } from "react";
import { DEPARTMENTS } from "@/lib/office/floor-plan";

/**
 * The graceful fallback.
 *
 * The 2D floor plan is the fallback when WebGL is unavailable or the device
 * is too slow for the 3D scene. It is drawn from the same floor-plan
 * definition as the 3D scene, so the two always agree.
 */
export function OfficeFallback() {
  const [webgl, setWebgl] = useState<boolean | null>(null);

  // Detect WebGL once, on the client.
  useEffect(() => {
    try {
      const canvas = document.createElement("canvas");
      const context =
        canvas.getContext("webgl2") ?? canvas.getContext("webgl");
      setWebgl(Boolean(context));
    } catch {
      setWebgl(false);
    }
  }, []);

  return (
    <div className="nx-panel p-4">
      <h3 className="text-[0.8125rem] font-semibold text-[var(--nx-text)]">
        Office areas
      </h3>
      <p className="mt-1 text-[0.6875rem] text-[var(--nx-text-muted)]">
        {webgl === false
          ? "This browser cannot run the 3D view, so the 2D floor plan is used."
          : "The full floor plan is available in the 2D view."}
      </p>
      <ul className="mt-2 grid gap-1 sm:grid-cols-2">
        {DEPARTMENTS.map((department) => (
          <li
            key={department.id}
            className="flex items-center gap-2 rounded-[7px] bg-[var(--nx-surface-inset)] px-2.5 py-1.5"
          >
            <span
              className="h-2 w-2 shrink-0 rounded-full"
              style={{ backgroundColor: department.accent }}
              aria-hidden
            />
            <span className="min-w-0">
              <span className="block truncate text-[0.75rem] text-[var(--nx-text-secondary)]">
                {department.label}
              </span>
              <span className="block truncate text-[0.625rem] text-[var(--nx-text-subtle)]">
                {department.labelAr}
              </span>
            </span>
          </li>
        ))}
      </ul>
    </div>
  );
}
