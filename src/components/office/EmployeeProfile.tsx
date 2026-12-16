"use client";

import { StatusBadge, type BadgeTone } from "@/components/ui/StatusBadge";
import { useI18n } from "@/components/providers/I18nProvider";
import { employeeDisplayName } from "@/lib/employees/display-name";
import { appearanceFor } from "@/lib/office/appearance";
import { agentStatusLabel, recordStatusLabel } from "@/lib/i18n/labels";
import type { TranslationKey } from "@/lib/i18n/translations";
import type { OfficeEmployee } from "@/lib/types";

interface EmployeeProfileProps {
  employees: OfficeEmployee[];
  selectedEmployeeId: string | null;
  onSelectEmployee: (employeeId: string | null) => void;
  locale: "en" | "ar";
}

/**
 * The employee panel.
 *
 * The list shows every employee with their real status. Selecting one opens
 * their profile, which reads their real tasks and status from the database.
 */
export function EmployeeProfile({
  employees,
  selectedEmployeeId,
  onSelectEmployee,
  locale,
}: EmployeeProfileProps) {
  const { locale: activeLocale, t } = useI18n();
  const lang = activeLocale ?? locale;
  const isArabic = lang === "ar";

  const selected = employees.find((employee) => employee.id === selectedEmployeeId) ?? null;

  return (
    <aside className="nx-panel h-fit p-3">
      <p className="nx-eyebrow px-1">
        {isArabic ? "الموظفون" : "Employees"}
      </p>

      <ul className="mt-2 space-y-1">
        {employees.map((employee) => (
          <li key={employee.id}>
            <button
              type="button"
              onClick={() =>
                onSelectEmployee(
                  selectedEmployeeId === employee.id ? null : employee.id,
                )
              }
              aria-current={selectedEmployeeId === employee.id ? "true" : undefined}
              className={`w-full rounded-[7px] px-2.5 py-2 text-start transition ${
                selectedEmployeeId === employee.id
                  ? "bg-[var(--nx-accent-muted)]"
                  : "hover:bg-[var(--nx-surface-raised)]"
              }`}
            >
              <div className="flex items-center justify-between gap-2">
                <span className="min-w-0 truncate text-[0.8125rem] font-medium text-[var(--nx-text)]">
                  {employeeDisplayName(employee.role, lang, employee.name)}
                </span>
                <span
                  className={`h-2 w-2 shrink-0 rounded-full ${
                    employee.presence === "working" || employee.presence === "moving"
                      ? "ring-2 ring-[var(--nx-accent)] ring-offset-1 ring-offset-[var(--nx-surface)]"
                      : ""
                  }`}
                  style={{ backgroundColor: employee.statusColor }}
                  title={agentStatusLabel(lang, employee.presence)}
                  aria-hidden
                />
              </div>
              <p className="truncate text-[0.625rem] text-[var(--nx-text-subtle)]">
                {employee.title}
              </p>
              <p className="truncate text-[0.625rem] text-[var(--nx-text-muted)]">
                {agentStatusLabel(lang, employee.presence)}
                {employee.taskStatus ? ` · ${recordStatusLabel(lang, employee.taskStatus)}` : ""}
                {employee.taskKind ? ` · ${taskKindLabel(t, employee.taskKind)}` : ""}
              </p>
              {employee.orderReference ? (
                <p className="truncate text-[0.625rem] tabular-nums text-[var(--nx-text-secondary)]" dir="ltr">
                  {employee.orderReference}
                </p>
              ) : null}
            </button>
          </li>
        ))}
      </ul>

      {selected && (
        <div className="mt-3 border-t border-[var(--nx-border-subtle)] pt-3">
          <div className="mb-2 flex items-center justify-between gap-2">
            <p className="text-[0.6875rem] text-[var(--nx-text-muted)]">{t("office.records")}</p>
            <button
              type="button"
              onClick={() => onSelectEmployee(null)}
              className="shrink-0 rounded-[8px] border border-[var(--nx-border)] px-2 py-1 text-[0.6875rem] font-medium text-[var(--nx-text)]"
            >
              {t("office.close")}
            </button>
          </div>
          <ProfileDetails employee={selected} isArabic={isArabic} />
          <p className="mt-3 text-[0.6875rem] leading-relaxed text-[var(--nx-text-muted)]">{t("office.pose")}</p>
        </div>
      )}
    </aside>
  );
}

/**
 * The full profile of one employee.
 */
function ProfileDetails({
  employee,
  isArabic,
}: {
  employee: OfficeEmployee;
  isArabic: boolean;
}) {
  const appearance = appearanceFor(employee.id, employee.rawAvatar);
  const { t } = useI18n();

  const tone: BadgeTone =
    employee.presence === "working" || employee.presence === "completed"
      ? "success"
      : employee.presence === "waiting" || employee.presence === "moving" || employee.presence === "assigned"
        ? "warning"
        : employee.presence === "error"
          ? "error"
          : "neutral";

  return (
    <div>
      {/* The employee's appearance in the 3D scene, described in words. */}
      <div className="flex items-start gap-3">
        <div
          className="flex h-14 w-14 shrink-0 items-center justify-center rounded-[10px] border border-[var(--nx-border)] text-[1.1rem]"
          style={{ backgroundColor: `${employee.accentColor}22` }}
          aria-hidden
        >
          {appearance.garment === "abaya" ? "🧕" : "👔"}
        </div>

        <div className="min-w-0">
          <p className="truncate text-[0.9375rem] font-semibold text-[var(--nx-text)]">
            {employeeDisplayName(employee.role, isArabic ? "ar" : "en", employee.name)}
          </p>
          <p className="truncate text-xs text-[var(--nx-text-muted)]">{employee.title}</p>
          <p className="truncate text-[0.6875rem] text-[var(--nx-text-subtle)]">
            {isArabic ? employee.departmentLabelAr : employee.departmentLabel}
          </p>
        </div>
      </div>

      <div className="mt-2.5 flex flex-wrap gap-1.5">
        <StatusBadge tone={tone} dot>
          {agentStatusLabel(isArabic ? "ar" : "en", employee.presence)}
        </StatusBadge>
        <span className="inline-flex items-center rounded-[var(--radius-pill)] border border-[var(--nx-border-strong)] px-2.5 py-0.5 text-[0.75rem] text-[var(--nx-text-secondary)]">
          {appearance.garment === "abaya"
            ? isArabic
              ? "عباية"
              : "Abaya"
            : isArabic
              ? "ثوب"
              : "Thobe"}
        </span>
      </div>

      {/* The current task. */}
      <div className="mt-3">
        <p className="nx-eyebrow">
          {isArabic ? "المهمة الحالية" : "Current task"}
        </p>
        <p className="mt-1 text-[0.8125rem] leading-relaxed text-[var(--nx-text-secondary)]">
          {employee.currentTask ??
            (isArabic ? "في انتظار تكليف" : "Idle — awaiting an assignment.")}
        </p>
        {employee.taskKind ? (
          <p className="mt-1 text-[0.6875rem] text-[var(--nx-text-muted)]">
            {taskKindLabel(t, employee.taskKind)}
            {employee.taskStatus ? ` · ${employee.taskStatus}` : ""}
          </p>
        ) : null}
        {employee.orderReference ? (
          <p className="mt-1 text-[0.6875rem] tabular-nums text-[var(--nx-text-secondary)]" dir="ltr">
            {employee.orderReference}
          </p>
        ) : null}
        {employee.failureDetail ? (
          <p
            className="mt-2 rounded-[7px] border border-[var(--nx-error-border)] bg-[var(--nx-error-muted)] px-2.5 py-2 text-[0.6875rem] leading-relaxed text-[var(--nx-error)]"
            role="status"
          >
            <span className="font-semibold">{isArabic ? "تفاصيل الخطأ: " : "Task error: "}</span>
            {employee.failureDetail}
          </p>
        ) : null}
      </div>

      {/* The assigned work. */}
      <div className="mt-3">
        <p className="nx-eyebrow">
          {isArabic ? "المهام المسندة" : "Assigned tasks"}
          <span className="ms-1 tabular-nums text-[var(--nx-text-subtle)]">
            {employee.taskCount}
          </span>
        </p>

        {employee.taskTitles.length > 0 ? (
          <ul className="mt-1 space-y-1">
            {employee.taskTitles.map((title, index) => (
              <li
                key={`${title}-${index}`}
                className="truncate rounded-[6px] bg-[var(--nx-surface-inset)] px-2 py-1 text-[0.6875rem] text-[var(--nx-text-secondary)]"
              >
                {title}
              </li>
            ))}
          </ul>
        ) : (
          <p className="mt-1 text-[0.6875rem] text-[var(--nx-text-subtle)]">
            {isArabic ? "لا توجد مهام مسندة" : "No assigned tasks."}
          </p>
        )}
      </div>

      {/* The recently completed work. */}
      <div className="mt-3">
        <p className="nx-eyebrow">
          {isArabic ? "مهام منجزة" : "Recently completed"}
          <span className="ms-1 tabular-nums text-[var(--nx-text-subtle)]">
            {employee.completedTaskCount}
          </span>
        </p>

        {employee.recentTaskTitles.length > 0 ? (
          <ul className="mt-1 space-y-1">
            {employee.recentTaskTitles.map((title, index) => (
              <li
                key={`${title}-${index}`}
                className="truncate rounded-[6px] bg-[var(--nx-surface-inset)] px-2 py-1 text-[0.6875rem] text-[var(--nx-text-subtle)]"
              >
                {title}
              </li>
            ))}
          </ul>
        ) : (
          <p className="mt-1 text-[0.6875rem] text-[var(--nx-text-subtle)]">
            {isArabic ? "لا توجد مهام منجزة" : "No completed tasks yet."}
          </p>
        )}
      </div>

      <p className="mt-3 text-[0.625rem] text-[var(--nx-text-subtle)]">
        {isArabic ? "محطة العمل" : "Workstation"}: {employee.workstationLabel}
      </p>
    </div>
  );
}

function taskKindLabel(t: (key: TranslationKey) => string, kind: string): string {
  if (kind === "review_order") return t("taskKind.review_order");
  return kind;
}
