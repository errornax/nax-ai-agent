"use client";

import { useI18n } from "@/components/providers/I18nProvider";
import { employeeDisplayName } from "@/lib/employees/display-name";
import { DEPARTMENTS, OFFICE_BOUNDS } from "@/lib/office/floor-plan";
import type { OfficeEmployee } from "@/lib/types";

interface OfficeFloorPlan2DProps {
  employees: OfficeEmployee[];
  focusedDepartment: string | null;
  selectedEmployeeId: string | null;
  onSelectEmployee: (employeeId: string | null) => void;
}

/**
 * The 2D floor plan.
 *
 * The fallback view for devices that cannot run WebGL, and the clearer view
 * for reading the layout. It is drawn from the same floor-plan definition as
 * the 3D scene, so the two always agree.
 */
export function OfficeFloorPlan2D({
  employees,
  focusedDepartment,
  selectedEmployeeId,
  onSelectEmployee,
}: OfficeFloorPlan2DProps) {
  const { locale } = useI18n();
  // The plan is drawn in a fixed 800 × 560 coordinate space and scaled to
  // fit, so the proportions never distort.
  const width = OFFICE_BOUNDS.width;
  const depth = OFFICE_BOUNDS.depth;
  const padding = 24;
  const scale = Math.min((800 - padding * 2) / width, (560 - padding * 2) / depth);

  function project(x: number, z: number) {
    return {
      left: padding + (x + width / 2) * scale,
      top: padding + (z + depth / 2) * scale,
    };
  }

  return (
    <div className="nx-panel h-full w-full overflow-auto p-4">
      <svg
        viewBox="0 0 800 560"
        className="h-full w-full"
        role="img"
        aria-label="Office floor plan"
      >
        {/* The building outline */}
        <rect
          x={padding}
          y={padding}
          width={width * scale}
          height={depth * scale}
          fill="#e8e2d9"
          stroke="var(--nx-border-strong)"
          strokeWidth={2}
          rx={8}
        />

        {/* The departments */}
        {DEPARTMENTS.map((department) => {
          const position = project(department.x, department.z);
          const departmentWidth = department.width * scale;
          const departmentDepth = department.depth * scale;
          const isFocused = focusedDepartment === department.id;
          const isDimmed = focusedDepartment !== null && !isFocused;

          return (
            <g key={department.id} opacity={isDimmed ? 0.32 : 1}>
              <rect
                x={position.left - departmentWidth / 2}
                y={position.top - departmentDepth / 2}
                width={departmentWidth}
                height={departmentDepth}
                fill={`${department.accent}18`}
                stroke={department.accent}
                strokeWidth={isFocused ? 2.5 : 1.2}
                rx={6}
              />

              <text
                x={position.left}
                y={position.top - departmentDepth / 2 + 14}
                textAnchor="middle"
                fontSize={departmentWidth < 160 ? 8 : 11}
                fontWeight={600}
                fill="#3c352e"
              >
                {department.label}
              </text>

              <text
                x={position.left}
                y={position.top - departmentDepth / 2 + 29}
                textAnchor="middle"
                fontSize={9}
                fill="#6b6154"
                direction="rtl"
              >
                {department.labelAr}
              </text>
            </g>
          );
        })}

        {/* The employees */}
        {employees.map((employee) => {
          const position = project(employee.x, employee.z);
          const isSelected = selectedEmployeeId === employee.id;

          return (
            <g
              key={employee.id}
              onClick={() => onSelectEmployee(isSelected ? null : employee.id)}
              style={{ cursor: "pointer" }}
            >
              {isSelected && (
                <circle
                  cx={position.left}
                  cy={position.top}
                  r={13}
                  fill="none"
                  stroke={employee.accentColor}
                  strokeWidth={2}
                />
              )}

              <circle
                cx={position.left}
                cy={position.top}
                r={8}
                fill={employee.accentColor}
                stroke="#e8e2d9"
                strokeWidth={2}
              />

              <circle
                cx={position.left + 5}
                cy={position.top - 5}
                r={3}
                fill={employee.statusColor}
              />

              <text
                x={position.left}
                y={position.top + 24}
                textAnchor="middle"
                fontSize={9.5}
                fontWeight={600}
                fill="var(--nx-text-secondary)"
              >
                {employeeDisplayName(employee.role, locale, employee.name)}
              </text>
            </g>
          );
        })}
      </svg>
    </div>
  );
}
