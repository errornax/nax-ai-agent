"use client";

import { DEPARTMENTS, type DepartmentArea } from "@/lib/office/floor-plan";

interface OfficeNavigationProps {
  departments: DepartmentArea[];
  headcount: Record<string, number>;
  focusedDepartment: string | null;
  onFocusDepartment: (departmentId: string | null) => void;
  locale: "en" | "ar";
}

/**
 * The department navigation.
 *
 * Selecting a department moves the camera to it and highlights it. The
 * "headquarters" entry returns the camera to the full-office overview.
 */
export function OfficeNavigation({
  departments,
  headcount,
  focusedDepartment,
  onFocusDepartment,
  locale,
}: OfficeNavigationProps) {
  const isArabic = locale === "ar";

  const label = (department: DepartmentArea) =>
    isArabic ? department.labelAr : department.label;

  return (
    <nav className="nx-panel h-fit p-3" aria-label={isArabic ? "أقسام المكتب" : "Office areas"}>
      <p className="nx-eyebrow px-1">
        {isArabic ? "المقر" : "Headquarters"}
      </p>

      <ul className="mt-2 space-y-0.5">
        <li>
          <button
            type="button"
            onClick={() => onFocusDepartment(null)}
            aria-current={focusedDepartment === null ? "true" : undefined}
            className={`flex w-full items-center justify-between gap-2 rounded-[7px] px-2.5 py-2 text-start transition ${
              focusedDepartment === null
                ? "bg-[var(--nx-accent-muted)] text-[var(--nx-accent)]"
                : "text-[var(--nx-text-secondary)] hover:bg-[var(--nx-surface-raised)]"
            }`}
          >
            <span className="min-w-0">
              <span className="block truncate text-[0.8125rem] font-medium">
                {isArabic ? "المكتب كاملاً" : "Whole office"}
              </span>
              <span className="block truncate text-[0.625rem] text-[var(--nx-text-subtle)]">
                {isArabic ? "نظرة عامة" : "Overview"}
              </span>
            </span>
            <span className="shrink-0 text-[0.625rem] tabular-nums text-[var(--nx-text-subtle)]">
              {employeesInHeadquarters(departments, headcount)}
            </span>
          </button>
        </li>

        {departments.map((department) => {
          const isFocused = focusedDepartment === department.id;
          const count = headcount[department.id] ?? 0;

          return (
            <li key={department.id}>
              <button
                type="button"
                onClick={() => onFocusDepartment(isFocused ? null : department.id)}
                aria-current={isFocused ? "true" : undefined}
                className={`flex w-full items-center justify-between gap-2 rounded-[7px] px-2.5 py-2 text-start transition ${
                  isFocused
                    ? "bg-[var(--nx-accent-muted)] text-[var(--nx-accent)]"
                    : "text-[var(--nx-text-secondary)] hover:bg-[var(--nx-surface-raised)]"
                }`}
              >
                <span className="flex min-w-0 items-center gap-2">
                  {/* The area's own colour, so the palette matches the 3D scene. */}
                  <span
                    className="h-2 w-2 shrink-0 rounded-full"
                    style={{ backgroundColor: department.accent }}
                    aria-hidden
                  />
                  <span className="min-w-0">
                    <span className="block truncate text-[0.8125rem] font-medium">
                      {label(department)}
                    </span>
                    <span className="block truncate text-[0.625rem] text-[var(--nx-text-subtle)]">
                      {isArabic
                        ? department.descriptionAr.slice(0, 34)
                        : department.description.slice(0, 34)}
                    </span>
                  </span>
                </span>
                {count > 0 && (
                  <span className="shrink-0 text-[0.625rem] tabular-nums text-[var(--nx-text-subtle)]">
                    {count}
                  </span>
                )}
              </button>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}

/**
 * The number of people in the areas that have an employee — the total that
 * "whole office" shows.
 */
function employeesInHeadquarters(
  departments: DepartmentArea[],
  headcount: Record<string, number>,
): number {
  return departments.reduce(
    (total, department) => total + (headcount[department.id] ?? 0),
    0,
  );
}
