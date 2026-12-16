"use client";

import { Suspense, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Canvas, useFrame, useThree } from "@react-three/fiber";
import { Html, OrbitControls } from "@react-three/drei";
import * as THREE from "three";
import { OfficeArchitecture } from "@/components/office/OfficeArchitecture";
import { OfficeLighting } from "@/components/office/OfficeLighting";
import { CameraController, type CameraMode } from "@/components/office/CameraController";
import {
  EmployeeCharacter,
  type AnimationState,
} from "@/components/office/EmployeeCharacter";
import { useOfficeGeometries, useOfficeMaterials } from "@/lib/office/geometry";
import { useI18n } from "@/components/providers/I18nProvider";
import { employeeDisplayName } from "@/lib/employees/display-name";
import { appearanceFor } from "@/lib/office/appearance";
import { DEPARTMENT_BY_ID, DEPARTMENTS, OFFICE_BOUNDS } from "@/lib/office/floor-plan";
import { isRecentCompletion } from "@/lib/office/presence";
import type { OfficeActivity, OfficeEmployee } from "@/lib/types";

interface OfficeCanvasProps {
  employees: OfficeEmployee[];
  focusedDepartment: string | null;
  onSelectEmployee: (employeeId: string | null) => void;
  /** The camera mode requested by the surrounding UI. */
  mode: CameraMode;
  /** The employee the camera should fly to, if any. */
  focusEmployeeId: string | null;
}

/**
 * Watches the camera height and reports whether the roof should be removed.
 *
 * This has to live inside the canvas, because `useFrame` only runs within
 * the React Three Fiber tree.
 */
function CutawayWatcher({
  onChange,
}: {
  onChange: (state: { cutaway: boolean; openWalls: boolean }) => void;
}) {
  const current = useRef({ cutaway: false, openWalls: false });

  useFrame(({ camera }) => {
    // The roof comes off when the camera looks down into the building.
    const cutaway = camera.position.y > OFFICE_BOUNDS.wallHeight + 1.5;

    // The walls nearest the camera are dropped whenever the camera is high
    // enough to see over them, and also at eye level, where a full-height
    // partition would hide the room.
    const openWalls = cutaway || camera.position.y < 4.2;

    if (cutaway !== current.current.cutaway || openWalls !== current.current.openWalls) {
      current.current = { cutaway, openWalls };
      onChange({ cutaway, openWalls });
    }
  });

  return null;
}

/**
 * Publishes the orbit controls to the development scene handle.
 *
 * The controls are created after the canvas mounts, so they cannot be read
 * in `onCreated`. The orbit controls hold their own target and re-aim the
 * camera on every frame, so a test that moves the camera by hand has to move
 * their target too.
 */
function ControlsHandle() {
  const controls = useThree((state) => state.controls);

  useEffect(() => {
    if (process.env.NODE_ENV === "production") return;
    const handle = (
      window as unknown as {
        __nexusOfficeScene?: { controls?: unknown };
      }
    ).__nexusOfficeScene;
    if (handle) handle.controls = controls;
  }, [controls]);

  return null;
}

/**
 * Maps an employee's real activity to the animation to play.
 *
 * There is no random idle animation here: an employee is shown working only
 * when their agent status actually says they are working.
 */
export function animationFor(activity: OfficeActivity): AnimationState {
  switch (activity) {
    case "working":
      return "typing";
    case "reading":
      return "reading";
    case "reviewing":
      return "reviewing";
    case "meeting":
      return "meeting";
    case "discussing":
      return "discussing";
    case "on_break":
      return "on_break";
    case "waiting":
      return "waiting";
    case "idle":
    default:
      return "idle";
  }
}

/** The character animation for a presence that already includes travel. */
export function characterStateFor(employee: { presence?: string; activity: OfficeActivity }): AnimationState {
  if (employee.presence === "moving") return "walking";
  if (employee.presence === "working") return "typing";
  if (employee.presence === "waiting") return "waiting";
  return animationFor(employee.activity);
}

function presenceBadge(employee: OfficeEmployee, now: number, locale: "en" | "ar"): { key: string; label: string; tone: string } {
  const completed =
    employee.taskStatus === "completed" &&
    !employee.atWork &&
    isRecentCompletion(employee.lastCompletedAt, now);
  const presence = completed ? "completed" : employee.presence;
  const labels: Record<string, { en: string; ar: string }> = {
    idle: { en: "IDLE", ar: "متاح" },
    assigned: { en: "ASSIGNED", ar: "مُكلّف" },
    moving: { en: "WALKING", ar: "يتحرك" },
    working: { en: "WORKING", ar: "يعمل" },
    waiting: { en: "WAITING", ar: "بانتظار" },
    completed: { en: "COMPLETED", ar: "مكتمل" },
    error: { en: "ERROR", ar: "خطأ" },
  };
  const tones: Record<string, string> = {
    idle: "border-white/30 bg-slate-950/70 text-slate-100",
    assigned: "border-amber-200/40 bg-slate-950/75 text-amber-100",
    moving: "border-sky-200/40 bg-slate-950/75 text-sky-100",
    working: "border-emerald-200/50 bg-slate-950/75 text-emerald-100",
    waiting: "border-amber-200/40 bg-slate-950/75 text-amber-100",
    completed: "border-teal-200/50 bg-slate-950/75 text-teal-100",
    error: "border-rose-200/50 bg-slate-950/75 text-rose-100",
  };
  return {
    key: presence,
    label: labels[presence]?.[locale] ?? labels.idle[locale],
    tone: tones[presence] ?? tones.idle,
  };
}

/**
 * The 3D office.
 *
 * Renders the architecture, the seven employees at their real workstations,
 * and the camera rig. The scene is entirely procedural, so it loads with no
 * asset downloads.
 */
export function OfficeCanvas({
  employees,
  focusedDepartment,
  onSelectEmployee,
  mode,
  focusEmployeeId,
}: OfficeCanvasProps) {
  const { locale } = useI18n();
  const geometries = useOfficeGeometries();
  const materials = useOfficeMaterials();
  const [selectedId, setSelectedId] = useState<string | null>(null);

  // The camera flies to a department, or to an employee when one is picked.
  const focus = useMemo(() => {
    if (focusEmployeeId) {
      const employee = employees.find((item) => item.id === focusEmployeeId);
      if (employee) return { x: employee.x, z: employee.z };
    }
    if (!focusedDepartment) return null;
    const department = DEPARTMENT_BY_ID[focusedDepartment as keyof typeof DEPARTMENT_BY_ID];
    return department ? { x: department.x, z: department.z } : null;
  }, [focusedDepartment, focusEmployeeId, employees]);

  const dimmedDepartments = useMemo(() => {
    if (!focusedDepartment) return [];
    return DEPARTMENTS.map((department) => department.id).filter(
      (id) => id !== focusedDepartment,
    );
  }, [focusedDepartment]);

  // The cutaway.
  //
  // A real office has a ceiling, but a ceiling hides the whole floor plate
  // the moment the camera rises above it. The roof is therefore removed
  // whenever the camera is high enough to look down into the building, and
  // the near walls are dropped at the same time, so the rooms stay open to
  // view. It is the way an architectural model is presented.
  //
  // The camera height is read inside the canvas by `CutawayWatcher`, because
  // `useFrame` only works within the React Three Fiber tree.
  const [cutaway, setCutaway] = useState(false);
  const [openWalls, setOpenWalls] = useState(false);

  const selectEmployee = useCallback(
    (employeeId: string | null) => {
      setSelectedId(employeeId);
      onSelectEmployee(employeeId);
    },
    [onSelectEmployee],
  );

  return (
    <div className="relative h-full w-full overflow-hidden rounded-[11px] bg-[#e8e2d9]">
      <Canvas
        shadows
        dpr={[1, 1.5]}
        camera={{ position: [11, 13, 12], fov: 42, near: 0.1, far: 220 }}
        gl={{ antialias: true, powerPreference: "high-performance" }}
        onCreated={(state) => {
          const { scene, gl } = state;
          scene.background = new THREE.Color("#e7e3dd");
          scene.fog = new THREE.Fog("#e7e3dd", 70, 145);
          gl.toneMapping = THREE.ACESFilmicToneMapping;
          gl.toneMappingExposure = 1.08;

          // A development-only handle so the scene can be inspected from a
          // browser test: how many meshes, how many employees, where they
          // stand, and how many draw calls the frame costs. It is never
          // exposed in a production build.
          if (process.env.NODE_ENV !== "production") {
            (
              window as unknown as {
                __nexusOfficeScene?: {
                  scene: unknown;
                  gl: unknown;
                  camera: unknown;
                  controls: unknown;
                };
              }
            ).__nexusOfficeScene = {
              scene,
              gl,
              camera: state.camera,
              controls: state.controls,
            };
          }
        }}
      >
        <Suspense fallback={null}>
          <CutawayWatcher
            onChange={(state) => {
              setCutaway(state.cutaway);
              setOpenWalls(state.openWalls);
            }}
          />

          <OfficeLighting />

          <OfficeArchitecture
            geometries={geometries}
            materials={materials}
            focusedDepartment={focusedDepartment}
            dimmedDepartments={dimmedDepartments}
            cutaway={cutaway}
            openWalls={openWalls}
          />

          {employees.map((employee) => {
            const displayName = employeeDisplayName(employee.role, locale, employee.name);
            const appearance = appearanceFor(employee.id, employee.rawAvatar);
            const badge = presenceBadge(employee, Date.now(), locale);
            return (
            <group
              key={employee.id}
              position={[employee.x, 0, employee.z]}
              rotation={[0, employee.rotationY, 0]}
              name={`employee:${employee.id}`}
              userData={{
                employeeId: employee.id,
                employeeName: displayName,
                departmentId: employee.departmentId,
                activity: employee.activity,
                garment: appearanceFor(employee.id, employee.rawAvatar).garment,
              }}
            >
              <EmployeeCharacter
                appearance={appearance}
                state={characterStateFor(employee)}
                name={displayName}
                selected={selectedId === employee.id}
                accent={employee.accentColor}
                onSelect={() => selectEmployee(employee.id)}
              />
              <Html position={[0, appearance.height + 0.38, 0]} center distanceFactor={10} className="pointer-events-none select-none">
                <div
                  aria-label={`${displayName}: ${badge.label}`}
                  className={`flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-[11px] font-semibold tracking-[0.08em] shadow-lg backdrop-blur-md transition-all duration-200 ${badge.tone}`}
                  style={{ animation: "officeStatusAppear 220ms ease-out both" }}
                >
                  <span
                    className={`h-1.5 w-1.5 rounded-full ${
                      badge.key === "working" ? "animate-pulse bg-emerald-400 shadow-[0_0_9px_#4ade80]" :
                      badge.key === "error" ? "bg-rose-400 shadow-[0_0_7px_#fb7185]" :
                      badge.key === "completed" ? "bg-teal-300 shadow-[0_0_7px_#5eead4]" :
                      badge.key === "moving" ? "bg-sky-300" :
                      badge.key === "assigned" || badge.key === "waiting" ? "bg-amber-300" : "bg-slate-300"
                    }`}
                  />
                  {badge.label}
                </div>
              </Html>
            </group>
            );
          })}

          <ControlsHandle />

          <CameraController mode={mode} focus={focus} portrait={Boolean(focusEmployeeId)} />

          <OrbitControls
            makeDefault
            enableDamping
            dampingFactor={0.075}
            minDistance={3.5}
            maxDistance={72}
            minPolarAngle={0.12}
            maxPolarAngle={Math.PI / 2.08}
            target={[0, 0.9, 0]}
            enablePan
            panSpeed={0.8}
            screenSpacePanning={false}
          />
        </Suspense>
      </Canvas>

      {/* A hint that the office can be navigated. */}
      <p className="pointer-events-none absolute bottom-3 start-3 rounded-[7px] bg-[rgba(255,253,249,0.82)] px-2.5 py-1 text-[0.625rem] text-[#4a423a] shadow-sm backdrop-blur">
        Drag to orbit · scroll to zoom · right-drag to pan · click an employee
      </p>
    </div>
  );
}
