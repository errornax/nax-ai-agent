"use client";

import { useEffect, useMemo, useReducer, useState } from "react";
import dynamic from "next/dynamic";
import Link from "next/link";
import { OfficeFloorPlan2D } from "@/components/office/OfficeFloorPlan2D";
import { OfficeNavigation } from "@/components/office/OfficeNavigation";
import { OfficeCameraControls } from "@/components/office/OfficeCameraControls";
import { EmployeeProfile } from "@/components/office/EmployeeProfile";
import { OfficeDashboard } from "@/components/office/OfficeDashboard";
import { LanguageSwitcher } from "@/components/i18n/LanguageSwitcher";
import { useI18n } from "@/components/providers/I18nProvider";
import { useFormat } from "@/components/providers/useFormat";
import { DEPARTMENTS } from "@/lib/office/floor-plan";
import {
  createOfficeShellState,
  officeShellReducer,
} from "@/lib/office/live-state";
import { createOfficePoller, fetchOfficeSnapshot } from "@/lib/office/poll";
import { usePresentedEmployees } from "@/components/office/useEmployeeTravel";
import {
  DEFAULT_OFFICE_POLL_INTERVAL_MS,
  type OfficeActivityItem,
} from "@/lib/office/snapshot";
import type { OfficeEmployee, OfficeMetrics, OfficeTask } from "@/lib/types";

/**
 * The 3D office is heavy, so it is loaded on the client only, on demand.
 * The 2D plan is always available beside it and is the fallback when WebGL
 * is unavailable or the device is too slow.
 */
const OfficeCanvas = dynamic(
  () => import("@/components/office/OfficeCanvas").then((module) => module.OfficeCanvas),
  {
    ssr: false,
    loading: () => <OfficeLoadingState />,
  },
);

interface OfficeShellProps {
  employees: OfficeEmployee[];
  metrics: OfficeMetrics;
  tasks: OfficeTask[];
  activity: OfficeActivityItem[];
  /** When the server snapshot was read. */
  initialUpdatedAt: string;
  /** How often to read a new snapshot while this screen is open. */
  pollIntervalMs?: number;
}

/**
 * The loading state for the 3D scene.
 */
function OfficeLoadingState() {
  return (
    <div className="flex h-full w-full flex-col items-center justify-center gap-3 bg-[#e6ded2]">
      <div className="h-8 w-8 animate-spin rounded-full border-2 border-[#b9ae9c] border-t-[#2f6b52]" />
      <p className="text-sm font-medium text-[#4a423a]">Preparing the office…</p>
      <p className="text-xs text-[#7a7062]">Building the 3D floor plate</p>
    </div>
  );
}

/**
 * The office screen.
 *
 * The 3D office is the primary view. The navigation moves the camera to a
 * department, the employee list selects a person, and the dashboard shows
 * the company's real state on the wall screens.
 */
export function OfficeShell({
  employees,
  metrics,
  tasks,
  activity,
  initialUpdatedAt,
  pollIntervalMs = DEFAULT_OFFICE_POLL_INTERVAL_MS,
}: OfficeShellProps) {
  const { locale, t } = useI18n();
  const { time } = useFormat();
  const [webgl, setWebgl] = useState<boolean | null>(null);
  const [areasOpen, setAreasOpen] = useState(false);
  const [peopleOpen, setPeopleOpen] = useState(false);
  const [state, dispatch] = useReducer(
    officeShellReducer,
    undefined,
    () =>
      createOfficeShellState({
        employees,
        metrics,
        tasks,
        activity,
        updatedAt: initialUpdatedAt,
      }),
  );

  const { interaction, data } = state;
  const {
    focusedDepartment,
    selectedEmployeeId,
    focusEmployeeId,
    mode,
    view,
    dashboardOpen,
  } = interaction;

  // Refresh the figures without remounting the scene. The canvas keeps its
  // own camera; this effect only replaces the company data.
  useEffect(() => {
    const poller = createOfficePoller({
      intervalMs: pollIntervalMs,
      fetchSnapshot: fetchOfficeSnapshot,
      onSuccess: (snapshot) => dispatch({ type: "snapshot", snapshot }),
      onError: () => dispatch({ type: "refresh-error" }),
    });
    poller.start();
    return () => poller.stop();
  }, [pollIntervalMs]);

  useEffect(() => {
    try {
      const canvas = document.createElement("canvas");
      const context = canvas.getContext("webgl2") ?? canvas.getContext("webgl");
      setWebgl(Boolean(context));
    } catch {
      setWebgl(false);
    }
  }, []);

  useEffect(() => {
    if (selectedEmployeeId) setPeopleOpen(true);
  }, [selectedEmployeeId]);

  const headcount = useMemo(() => {
    const counts: Record<string, number> = {};
    for (const department of DEPARTMENTS) {
      counts[department.id] = data.employees.filter(
        (employee) => employee.role === department.role,
      ).length;
    }
    return counts;
  }, [data]);

  const presentedEmployees = usePresentedEmployees(data.employees);
  const focusedDepartmentData = focusedDepartment
    ? DEPARTMENTS.find((department) => department.id === focusedDepartment) ?? null
    : null;

  const handleSelectEmployee = (employeeId: string | null) => {
    dispatch({ type: "select-employee", employeeId });
  };

  const handleFocusDepartment = (departmentId: string | null) => {
    dispatch({ type: "focus-department", departmentId });
  };

  const handleResetCamera = () => {
    dispatch({ type: "reset-camera" });
  };

  const updatedLabel = data.updatedAt
    ? `${locale === "ar" ? "آخر تحديث" : "Updated"} ${time(data.updatedAt)}`
    : null;
  const show3d = view === "3d" && webgl !== false;
  const placeName = focusedDepartmentData
    ? locale === "ar"
      ? focusedDepartmentData.labelAr
      : focusedDepartmentData.label
    : t("nav.office");

  return (
    <div className="flex h-dvh flex-col bg-[var(--nx-bg)]">
      <header className="flex shrink-0 flex-wrap items-center gap-2 border-b border-[var(--nx-border)] px-3 py-2">
        <Link
          href="/dashboard"
          className="inline-flex h-8 items-center rounded-[8px] border border-[var(--nx-border-strong)] px-3 text-[0.75rem] font-medium text-[var(--nx-text)]"
        >
          {t("office.back")}
        </Link>
        <p className="max-w-[16rem] truncate text-[0.6875rem] font-semibold text-[var(--nx-text)]">
          {t("app.name")}
        </p>
        <h1 className="min-w-0 truncate text-sm font-semibold text-[var(--nx-text)]">{placeName}</h1>
        <span className="rounded-full border border-[var(--nx-warning-border)] bg-[var(--nx-warning-muted)] px-2 py-0.5 text-[0.625rem] font-semibold text-[var(--nx-text)]">
          {t("settings.demo")}
        </span>
        <p className="hidden min-w-0 flex-1 truncate text-[0.6875rem] text-[var(--nx-text-muted)] lg:block">
          {t("office.pose")}
        </p>
        <div className="ms-auto flex flex-wrap items-center gap-2">
          <LanguageSwitcher />
          <button
            type="button"
            className="rounded-[8px] border border-[var(--nx-border)] px-2.5 py-1 text-[0.6875rem] xl:hidden"
            aria-expanded={areasOpen}
            onClick={() => setAreasOpen((open) => !open)}
          >
            {t("office.areas")}
          </button>
          <button
            type="button"
            className="rounded-[8px] border border-[var(--nx-border)] px-2.5 py-1 text-[0.6875rem] xl:hidden"
            aria-expanded={peopleOpen}
            onClick={() => setPeopleOpen((open) => !open)}
          >
            {t("office.people")}
          </button>
          <p
            className="flex items-center gap-1.5 text-[0.625rem] text-[var(--nx-text-muted)]"
            aria-live="polite"
            data-office-connection={data.connection}
          >
            <span
              className={`inline-block h-1.5 w-1.5 rounded-full ${
                data.connection === "live" ? "bg-[var(--nx-success)]" : "bg-[var(--nx-warning)]"
              }`}
              aria-hidden
            />
            <span>
              {data.connection === "live"
                ? locale === "ar"
                  ? "متصل"
                  : "Live"
                : locale === "ar"
                  ? "تعذّر التحديث"
                  : "Refresh unavailable"}
            </span>
            {updatedLabel ? <time dateTime={data.updatedAt ?? undefined}>{updatedLabel}</time> : null}
          </p>
          <button
            type="button"
            onClick={() => dispatch({ type: "toggle-dashboard" })}
            className={`rounded-[9px] border px-3 py-1.5 text-[0.6875rem] font-medium transition ${
              dashboardOpen
                ? "border-[var(--nx-accent-border)] bg-[var(--nx-accent-muted)] text-[var(--nx-accent)]"
                : "border-[var(--nx-border)] text-[var(--nx-text-muted)] hover:text-[var(--nx-text)]"
            }`}
          >
            {locale === "ar" ? "لوحة البيانات" : "Dashboard"}
          </button>
          <div className="flex gap-1 rounded-[9px] border border-[var(--nx-border)] p-1">
            {(
              [
                { value: "3d", label: "3D" },
                { value: "2d", label: "2D" },
              ] as const
            ).map((option) => (
              <button
                key={option.value}
                type="button"
                disabled={option.value === "3d" && webgl === false}
                onClick={() => dispatch({ type: "set-view", view: option.value })}
                className={`rounded-[6px] px-3 py-1 text-[0.6875rem] font-medium transition disabled:opacity-40 ${
                  (option.value === "3d" ? show3d : !show3d)
                    ? "bg-[var(--nx-accent)] text-[var(--nx-accent-fg)]"
                    : "text-[var(--nx-text-muted)] hover:text-[var(--nx-text)]"
                }`}
              >
                {option.label}
              </button>
            ))}
          </div>
        </div>
      </header>

      <div className="relative min-h-0 flex-1">
        <div className="absolute inset-0">
          {show3d ? (
            <OfficeCanvas
              employees={presentedEmployees}
              focusedDepartment={focusedDepartment}
              onSelectEmployee={handleSelectEmployee}
              mode={mode}
              focusEmployeeId={focusEmployeeId}
            />
          ) : (
            <OfficeFloorPlan2D
              employees={presentedEmployees}
              focusedDepartment={focusedDepartment}
              onSelectEmployee={handleSelectEmployee}
              selectedEmployeeId={selectedEmployeeId}
            />
          )}
        </div>

        {webgl === false && (
          <p className="absolute inset-x-3 top-3 z-20 rounded-[10px] border border-[var(--nx-border)] bg-[var(--nx-bg)] px-3 py-2 text-xs text-[var(--nx-text-secondary)]">
            {t("office.webgl")}
          </p>
        )}

        <div
          className={`absolute start-3 top-3 z-10 max-h-[calc(100%-6.5rem)] w-[15rem] overflow-y-auto ${
            areasOpen ? "block" : "hidden"
          } xl:block`}
        >
          <OfficeNavigation
            departments={DEPARTMENTS}
            headcount={headcount}
            focusedDepartment={focusedDepartment}
            onFocusDepartment={handleFocusDepartment}
            locale={locale}
          />
        </div>

        <div
          className={`absolute end-3 top-3 z-10 max-h-[calc(100%-6.5rem)] w-[19rem] overflow-y-auto ${
            peopleOpen ? "block" : "hidden"
          } xl:block`}
        >
          <EmployeeProfile
            employees={presentedEmployees}
            selectedEmployeeId={selectedEmployeeId}
            onSelectEmployee={handleSelectEmployee}
            locale={locale}
          />
        </div>

        <div className="absolute inset-x-3 bottom-3 z-10 xl:inset-x-[16.5rem]">
          <div className="nx-panel px-3 py-2">
            <OfficeCameraControls
              mode={mode}
              onModeChange={(next) => dispatch({ type: "set-mode", mode: next })}
              onReset={handleResetCamera}
              hasFocus={Boolean(focusedDepartment || focusEmployeeId)}
            />
          </div>
        </div>

        {dashboardOpen && (
          <div className="absolute inset-x-3 bottom-20 z-20 max-h-[45%] overflow-y-auto">
            <OfficeDashboard
              metrics={data.metrics}
              tasks={data.tasks}
              activity={data.activity}
              employees={presentedEmployees}
              locale={locale}
            />
          </div>
        )}
      </div>
    </div>
  );
}
