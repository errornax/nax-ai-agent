"use client";

import { useState } from "react";
import { OfficeCanvas } from "@/components/office/OfficeCanvas";
import { OfficeFloorPlan2D } from "@/components/office/OfficeFloorPlan2D";
import { Button } from "@/components/ui/Button";
import { StatusBadge } from "@/components/ui/StatusBadge";
import { DEPARTMENTS } from "@/lib/office/floor-plan";
import type { OfficeEmployee } from "@/lib/types";

interface OfficeShellProps {
  employees: OfficeEmployee[];
}

/**
 * The office screen.
 *
 * The 3D office is the primary view. A 2D floor plan is always available
 * beside it, which serves as the fallback when WebGL is unavailable or the
 * device is too slow for the 3D scene.
 */
export function OfficeShell({ employees }: OfficeShellProps) {
  const [focusedDepartment, setFocusedDepartment] = useState<string | null>(null);
  const [selectedEmployeeId, setSelectedEmployeeId] = useState<string | null>(null);
  const [view, setView] = useState<"3d" | "2d">("3d");

  const selected = employees.find((employee) => employee.id === selectedEmployeeId) ?? null;

  const inFocusedDepartment = focusedDepartment
    ? employees.filter((employee) => {
        const department = DEPARTMENTS.find(
          (item) => item.role === employee.role,
        );
        return department?.id === focusedDepartment;
      })
    : employees;

  return (
    <div className="grid gap-4 xl:grid-cols-[16rem_1fr_18rem]">
      {/* Department navigation */}
      <nav className="nx-panel h-fit p-3">
        <p className="nx-eyebrow px-1">Departments</p>
        <ul className="mt-2 space-y-0.5">
          <li>
            <button
              type="button"
              onClick={() => setFocusedDepartment(null)}
              className={`w-full rounded-[7px] px-2.5 py-2 text-start text-[0.8125rem] transition ${
                focusedDepartment === null
                  ? "bg-[var(--nx-accent-muted)] text-[var(--nx-accent)]"
                  : "text-[var(--nx-text-secondary)] hover:bg-[var(--nx-surface-raised)]"
              }`}
            >
              Whole office
            </button>
          </li>
          {DEPARTMENTS.map((department) => {
            const count = employees.filter(
              (employee) => employee.role === department.role,
            ).length;

            return (
              <li key={department.id}>
                <button
                  type="button"
                  onClick={() => setFocusedDepartment(department.id)}
                  className={`flex w-full items-center justify-between gap-2 rounded-[7px] px-2.5 py-2 text-start transition ${
                    focusedDepartment === department.id
                      ? "bg-[var(--nx-accent-muted)] text-[var(--nx-accent)]"
                      : "text-[var(--nx-text-secondary)] hover:bg-[var(--nx-surface-raised)]"
                  }`}
                >
                  <span className="min-w-0">
                    <span className="block truncate text-[0.8125rem] font-medium">
                      {department.label}
                    </span>
                    <span className="block truncate text-[0.625rem] text-[var(--nx-text-subtle)]">
                      {department.labelAr}
                    </span>
                  </span>
                  <span className="shrink-0 text-[0.625rem] tabular-nums text-[var(--nx-text-subtle)]">
                    {count}
                  </span>
                </button>
              </li>
            );
          })}
        </ul>
      </nav>

      {/* The office itself */}
      <div className="min-w-0">
        <div className="mb-3 flex items-center justify-between gap-3">
          <div>
            <h2 className="text-sm font-semibold text-[var(--nx-text)]">
              {focusedDepartment
                ? DEPARTMENTS.find((department) => department.id === focusedDepartment)?.label
                : "NEXUS AI Corporation"}
            </h2>
            <p className="text-xs text-[var(--nx-text-muted)]">
              {focusedDepartment
                ? DEPARTMENTS.find((department) => department.id === focusedDepartment)?.description
                : "Nine departments, seven AI employees, all at their real workstations."}
            </p>
          </div>

          <div className="flex shrink-0 gap-1 rounded-[9px] border border-[var(--nx-border)] p-1">
            {(
              [
                { value: "3d", label: "3D" },
                { value: "2d", label: "2D" },
              ] as const
            ).map((option) => (
              <button
                key={option.value}
                type="button"
                onClick={() => setView(option.value)}
                className={`rounded-[6px] px-3 py-1 text-[0.6875rem] font-medium transition ${
                  view === option.value
                    ? "bg-[var(--nx-accent)] text-[var(--nx-accent-contrast)]"
                    : "text-[var(--nx-text-muted)] hover:text-[var(--nx-text)]"
                }`}
              >
                {option.label}
              </button>
            ))}
          </div>
        </div>

        <div className="h-[calc(100vh-16rem)] min-h-[28rem]">
          {view === "3d" ? (
            <OfficeCanvas
              employees={employees}
              focusedDepartment={focusedDepartment}
              onSelectEmployee={setSelectedEmployeeId}
            />
          ) : (
            <OfficeFloorPlan2D
              employees={employees}
              focusedDepartment={focusedDepartment}
              onSelectEmployee={setSelectedEmployeeId}
              selectedEmployeeId={selectedEmployeeId}
            />
          )}
        </div>
      </div>

      {/* The employee panel */}
      <aside className="nx-panel h-fit p-3">
        <p className="nx-eyebrow px-1">
          {focusedDepartment ? "In this department" : "All employees"}
        </p>

        <ul className="mt-2 space-y-1">
          {inFocusedDepartment.map((employee) => (
            <li key={employee.id}>
              <button
                type="button"
                onClick={() => setSelectedEmployeeId(employee.id)}
                className={`w-full rounded-[7px] px-2.5 py-2 text-start transition ${
                  selectedEmployeeId === employee.id
                    ? "bg-[var(--nx-accent-muted)]"
                    : "hover:bg-[var(--nx-surface-raised)]"
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="min-w-0 truncate text-[0.8125rem] font-medium text-[var(--nx-text)]">
                    {employee.name}
                  </span>
                  <span
                    className="h-2 w-2 shrink-0 rounded-full"
                    style={{ backgroundColor: employee.statusColor }}
                    title={employee.agentStatus}
                  />
                </div>
                <p className="truncate text-[0.625rem] text-[var(--nx-text-subtle)]">
                  {employee.title}
                </p>
              </button>
            </li>
          ))}
        </ul>

        {selected && (
          <div className="mt-3 border-t border-[var(--nx-border-subtle)] pt-3">
            <p className="text-[0.8125rem] font-semibold text-[var(--nx-text)]">
              {selected.name}
            </p>
            <p className="text-xs text-[var(--nx-text-muted)]">{selected.title}</p>

            <div className="mt-2">
              <StatusBadge tone={selected.agentStatus === "working" ? "success" : "neutral"} dot>
                {selected.agentStatus}
              </StatusBadge>
            </div>

            <p className="mt-2.5 text-[0.6875rem] leading-relaxed text-[var(--nx-text-secondary)]">
              {selected.currentTask ?? "Idle — awaiting an assignment."}
            </p>

            <p className="mt-2 text-[0.625rem] text-[var(--nx-text-subtle)]">
              Workstation: {selected.workstationLabel}
            </p>

            <Button
              type="button"
              variant="secondary"
              size="sm"
              className="mt-3 w-full"
              onClick={() => setSelectedEmployeeId(null)}
            >
              Clear selection
            </Button>
          </div>
        )}
      </aside>
    </div>
  );
}
