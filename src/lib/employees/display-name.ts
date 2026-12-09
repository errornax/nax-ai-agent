/**
 * Display names for the seven employees.
 *
 * The database keeps one `name` column and the original row. The screen
 * chooses Arabic or English from the employee's role, which does not change.
 * A stored name is used only when the role is not one of the seven.
 */

import type { Locale } from "@/lib/i18n/translations";

export const EMPLOYEE_ROSTER = {
  ceo: { en: "Naif", ar: "نايف" },
  customer_operations: { en: "Afnan", ar: "أفنان" },
  supplier_research: { en: "Yasser", ar: "ياسر" },
  purchasing: { en: "Salem", ar: "سالم" },
  digital_delivery: { en: "Mohammed", ar: "محمد" },
  quality_assurance: { en: "Azzouz", ar: "عزوز" },
  finance: { en: "Khaled", ar: "خالد" },
} as const;

export type EmployeeRosterRole = keyof typeof EMPLOYEE_ROSTER;

const ROSTER_ROLES = new Set<string>(Object.keys(EMPLOYEE_ROSTER));

function isRosterRole(role: string): role is EmployeeRosterRole {
  return ROSTER_ROLES.has(role);
}

/**
 * The name to show for an employee.
 *
 * Role wins. An unknown role keeps the stored name, so a future employee
 * is not given one of these seven names by mistake.
 */
export function employeeDisplayName(
  role: string | null | undefined,
  locale: Locale,
  storedName?: string | null,
): string {
  if (role && isRosterRole(role)) {
    return EMPLOYEE_ROSTER[role][locale === "ar" ? "ar" : "en"];
  }
  return storedName ?? "";
}

/** Up to two initials, for the employee card mark. */
export function employeeInitials(displayName: string): string {
  return displayName
    .split(/\s+/)
    .filter((part) => part.length > 0)
    .map((part) => part[0] ?? "")
    .join("")
    .slice(0, 2)
    .toLocaleUpperCase("en");
}
