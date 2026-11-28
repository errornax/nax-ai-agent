"use client";

import { Suspense, useMemo, useState } from "react";
import { Canvas } from "@react-three/fiber";
import { OrbitControls } from "@react-three/drei";
import * as THREE from "three";
import { OfficeArchitecture } from "@/components/office/OfficeArchitecture";
import { CameraController, type CameraMode } from "@/components/office/CameraController";
import { EmployeeAvatar, type AnimationState } from "@/components/office/EmployeeAvatar";
import { DEPARTMENT_BY_ID, DEPARTMENTS } from "@/lib/office/floor-plan";
import type { OfficeEmployee } from "@/lib/types";

interface OfficeCanvasProps {
  employees: OfficeEmployee[];
  focusedDepartment: string | null;
  onSelectEmployee: (employeeId: string | null) => void;
}

/**
 * Maps an employee's real agent status to the animation state to play.
 *
 * There is no random idle animation here: an employee is shown working only
 * when their agent status actually says they are working.
 */
function animationFor(employee: OfficeEmployee): AnimationState {
  switch (employee.agentStatus) {
    case "working":
      return "working";
    case "waiting":
      return "waiting";
    case "offline":
      return "idle";
    case "error":
      return "waiting";
    default:
      return "idle";
  }
}

/**
 * The 3D office.
 *
 * Renders the architecture, the digital human employees at their real
 * workstations, and the camera rig. The scene is entirely procedural, so it
 * loads with no asset downloads.
 */
export function OfficeCanvas({
  employees,
  focusedDepartment,
  onSelectEmployee,
}: OfficeCanvasProps) {
  const [mode, setMode] = useState<CameraMode>("isometric");
  const [selectedId, setSelectedId] = useState<string | null>(null);

  const focus = useMemo(() => {
    if (!focusedDepartment) return null;
    const department = DEPARTMENT_BY_ID[focusedDepartment as keyof typeof DEPARTMENT_BY_ID];
    return department ? { x: department.x, z: department.z } : null;
  }, [focusedDepartment]);

  const dimmedDepartments = useMemo(() => {
    if (!focusedDepartment) return [];
    return DEPARTMENTS.map((department) => department.id).filter(
      (id) => id !== focusedDepartment,
    );
  }, [focusedDepartment]);

  function selectEmployee(employeeId: string | null) {
    setSelectedId(employeeId);
    onSelectEmployee(employeeId);
  }

  return (
    <div className="relative h-full w-full overflow-hidden rounded-[11px] bg-[#0b0e14]">
      <Canvas
        shadows
        dpr={[1, 2]}
        camera={{ position: [22, 20, 22], fov: 45, near: 0.1, far: 200 }}
        gl={{ antialias: true, powerPreference: "high-performance" }}
        onCreated={({ scene }) => {
          scene.background = new THREE.Color("#0b0e14");
          scene.fog = new THREE.Fog("#0b0e14", 45, 95);
        }}
      >
        <Suspense fallback={null}>
          {/* Lighting */}
          <ambientLight intensity={0.55} color="#c7d6ee" />
          <hemisphereLight intensity={0.45} color="#dbeafe" groundColor="#0b0e14" />
          <directionalLight
            position={[18, 26, 14]}
            intensity={1.1}
            color="#ffffff"
            castShadow
            shadow-mapSize={[2048, 2048]}
            shadow-camera-left={-28}
            shadow-camera-right={28}
            shadow-camera-top={24}
            shadow-camera-bottom={-24}
            shadow-bias={-0.0004}
          />
          <pointLight position={[0, 9, 0]} intensity={0.5} distance={40} color="#9fb8d8" />

          <OfficeArchitecture
            focusedDepartment={focusedDepartment}
            dimmedDepartments={dimmedDepartments}
          />

          {employees.map((employee) => (
            <EmployeeAvatar
              key={employee.id}
              avatar={employee.avatar ? JSON.stringify(employee.avatar) : null}
              state={animationFor(employee)}
              name={employee.name}
              currentTask={employee.currentTask}
              selected={selectedId === employee.id}
              accent={employee.accentColor}
              onSelect={() => selectEmployee(employee.id)}
            />
          ))}

          <CameraController
            mode={mode}
            focus={focus}
            onManualControl={() => setMode((current) => current)}
          />

          <OrbitControls
            makeDefault
            enableDamping
            dampingFactor={0.08}
            minDistance={6}
            maxDistance={70}
            maxPolarAngle={Math.PI / 2.05}
            target={[0, 1, 0]}
          />
        </Suspense>
      </Canvas>

      {/* The camera mode switch */}
      <div className="absolute end-3 top-3 flex gap-1 rounded-[9px] border border-[var(--nx-border)] bg-[rgba(11,14,20,0.82)] p-1 backdrop-blur">
        {(
          [
            { value: "orbit", label: "Orbit" },
            { value: "isometric", label: "Iso" },
            { value: "top", label: "Top" },
          ] as const
        ).map((option) => (
          <button
            key={option.value}
            type="button"
            onClick={() => setMode(option.value)}
            className={`rounded-[6px] px-2.5 py-1 text-[0.6875rem] font-medium transition ${
              mode === option.value
                ? "bg-[var(--nx-accent)] text-[var(--nx-accent-contrast)]"
                : "text-[var(--nx-text-muted)] hover:text-[var(--nx-text)]"
            }`}
          >
            {option.label}
          </button>
        ))}
      </div>

      {/* A hint that the office can be navigated. */}
      <p className="pointer-events-none absolute bottom-3 start-3 rounded-[7px] bg-[rgba(11,14,20,0.72)] px-2.5 py-1 text-[0.625rem] text-[var(--nx-text-muted)] backdrop-blur">
        Drag to orbit · scroll to zoom · click an employee
      </p>
    </div>
  );
}
