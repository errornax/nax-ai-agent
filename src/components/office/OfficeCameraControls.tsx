"use client";

import type { CameraMode } from "@/components/office/CameraController";

interface OfficeCameraControlsProps {
  mode: CameraMode;
  onModeChange: (mode: CameraMode) => void;
  onReset: () => void;
  /** Whether the camera is currently focused on a department or employee. */
  hasFocus: boolean;
}

/**
 * The visible camera controls.
 *
 * The four views are the ones the camera rig supports. "Overview" returns to
 * the full-office isometric view and clears any focus.
 */
export function OfficeCameraControls({
  mode,
  onModeChange,
  onReset,
  hasFocus,
}: OfficeCameraControlsProps) {
  const views: Array<{ value: CameraMode; label: string; hint: string }> = [
    { value: "isometric", label: "Overview", hint: "The whole floor plate" },
    { value: "orbit", label: "Orbit", hint: "Turn around the office" },
    { value: "walk", label: "Walk", hint: "Stand inside the office" },
    { value: "top", label: "Plan", hint: "Look straight down" },
  ];

  return (
    <div className="mt-3 flex flex-wrap items-center justify-between gap-3">
      <div className="flex items-center gap-2">
        <span className="nx-eyebrow">Camera</span>
        <div
          className="flex gap-1 rounded-[9px] border border-[var(--nx-border)] p-1"
          role="group"
          aria-label="Camera view"
        >
          {views.map((view) => (
            <button
              key={view.value}
              type="button"
              onClick={() => onModeChange(view.value)}
              title={view.hint}
              aria-pressed={mode === view.value}
              className={`rounded-[6px] px-3 py-1 text-[0.6875rem] font-medium transition ${
                mode === view.value
                  ? "bg-[var(--nx-accent)] text-[var(--nx-accent-fg)]"
                  : "text-[var(--nx-text-muted)] hover:text-[var(--nx-text)]"
              }`}
            >
              {view.label}
            </button>
          ))}
        </div>
      </div>

      <button
        type="button"
        onClick={onReset}
        disabled={!hasFocus && mode === "isometric"}
        className="rounded-[9px] border border-[var(--nx-border)] px-3 py-1.5 text-[0.6875rem] font-medium text-[var(--nx-text-muted)] transition hover:border-[var(--nx-accent-border)] hover:text-[var(--nx-text)] disabled:cursor-not-allowed disabled:opacity-40"
      >
        Reset camera
      </button>
    </div>
  );
}
