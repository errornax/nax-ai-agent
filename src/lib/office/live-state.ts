/**
 * Office screen state.
 *
 * Interaction (who is selected, where the camera is aimed, 3D or 2D) and the
 * live company data are updated separately. A snapshot replaces the data
 * and leaves the interaction exactly as the viewer left it.
 */

import type { OfficeActivityItem, OfficeSnapshot } from "@/lib/office/snapshot";
import type { OfficeEmployee, OfficeMetrics, OfficeTask } from "@/lib/types";

export type OfficeCameraMode = "isometric" | "orbit" | "top" | "walk";

export type OfficeConnection = "live" | "error";

export interface OfficeInteractionState {
  focusedDepartment: string | null;
  selectedEmployeeId: string | null;
  focusEmployeeId: string | null;
  mode: OfficeCameraMode;
  view: "3d" | "2d";
  dashboardOpen: boolean;
}

export interface OfficeLiveData {
  employees: OfficeEmployee[];
  metrics: OfficeMetrics;
  tasks: OfficeTask[];
  activity: OfficeActivityItem[];
  updatedAt: string | null;
  connection: OfficeConnection;
}

export interface OfficeShellState {
  interaction: OfficeInteractionState;
  data: OfficeLiveData;
}

export type OfficeShellAction =
  | { type: "select-employee"; employeeId: string | null }
  | { type: "focus-department"; departmentId: string | null }
  | { type: "set-mode"; mode: OfficeCameraMode }
  | { type: "set-view"; view: "3d" | "2d" }
  | { type: "toggle-dashboard" }
  | { type: "reset-camera" }
  | { type: "snapshot"; snapshot: OfficeSnapshot }
  | { type: "refresh-error" };

export function createOfficeShellState(input: {
  employees: OfficeEmployee[];
  metrics: OfficeMetrics;
  tasks: OfficeTask[];
  activity: OfficeActivityItem[];
  updatedAt: string | null;
}): OfficeShellState {
  return {
    interaction: {
      focusedDepartment: null,
      selectedEmployeeId: null,
      focusEmployeeId: null,
      mode: "isometric",
      view: "3d",
      dashboardOpen: false,
    },
    data: {
      employees: input.employees,
      metrics: input.metrics,
      tasks: input.tasks,
      activity: input.activity,
      updatedAt: input.updatedAt,
      connection: "live",
    },
  };
}

function applySnapshot(snapshot: OfficeSnapshot): OfficeLiveData {
  return {
    employees: snapshot.employees,
    metrics: snapshot.metrics,
    tasks: snapshot.tasks,
    activity: snapshot.activity,
    updatedAt: snapshot.generatedAt,
    connection: "live",
  };
}

/**
 * Apply one office action.
 *
 * Snapshot and refresh-error copy the interaction object through unchanged.
 */
export function officeShellReducer(state: OfficeShellState, action: OfficeShellAction): OfficeShellState {
  switch (action.type) {
    case "select-employee":
      return {
        ...state,
        interaction: {
          ...state.interaction,
          selectedEmployeeId: action.employeeId,
          focusEmployeeId: action.employeeId ? action.employeeId : state.interaction.focusEmployeeId,
        },
      };
    case "focus-department":
      return {
        ...state,
        interaction: {
          ...state.interaction,
          focusedDepartment: action.departmentId,
          focusEmployeeId: null,
        },
      };
    case "set-mode":
      return {
        ...state,
        interaction: { ...state.interaction, mode: action.mode },
      };
    case "set-view":
      return {
        ...state,
        interaction: { ...state.interaction, view: action.view },
      };
    case "toggle-dashboard":
      return {
        ...state,
        interaction: { ...state.interaction, dashboardOpen: !state.interaction.dashboardOpen },
      };
    case "reset-camera":
      return {
        ...state,
        interaction: {
          ...state.interaction,
          focusedDepartment: null,
          selectedEmployeeId: null,
          focusEmployeeId: null,
          mode: "isometric",
        },
      };
    case "snapshot":
      return {
        interaction: state.interaction,
        data: applySnapshot(action.snapshot),
      };
    case "refresh-error":
      return {
        interaction: state.interaction,
        data: { ...state.data, connection: "error" },
      };
    default:
      return state;
  }
}
