"use client";

import { useMemo } from "react";
import * as THREE from "three";
import {
  DEPARTMENTS,
  OFFICE_BOUNDS,
  desksFor,
  CONFERENCE_TABLE,
  type DepartmentArea,
} from "@/lib/office/floor-plan";

/**
 * The office architecture.
 *
 * The building, the partitions, the floors, the ceilings, the desks, the
 * chairs, the monitors and the meeting table. Every department is visually
 * distinguishable by its accent colour and its furniture.
 *
 * The scene is built from plain geometry with physically-based materials.
 * It contains no texture downloads and no model files, so it loads
 * immediately and needs no network access.
 */

/** A shared set of geometries, built once and reused by every instance. */
function useGeometries() {
  return useMemo(
    () => ({
      box: new THREE.BoxGeometry(1, 1, 1),
      cylinder: new THREE.CylinderGeometry(1, 1, 1, 20),
      plane: new THREE.PlaneGeometry(1, 1),
    }),
    [],
  );
}

interface ArchitectureProps {
  /** The department the camera is focused on, if any. */
  focusedDepartment?: string | null;
  /** Departments that are dimmed because another is focused. */
  dimmedDepartments?: string[];
}

/**
 * The floor slab of a department.
 */
function DepartmentFloor({
  department,
  geometries,
}: {
  department: DepartmentArea;
  geometries: ReturnType<typeof useGeometries>;
}) {
  return (
    <mesh
      geometry={geometries.plane}
      rotation={[-Math.PI / 2, 0, 0]}
      position={[department.x, 0.01, department.z]}
      receiveShadow
    >
      <meshStandardMaterial
        color="#1c212b"
        roughness={0.75}
        metalness={0.05}
        polygonOffset
        polygonOffsetFactor={-1}
      />
    </mesh>
  );
}

/**
 * The walls around a department, with an optional glass partition.
 */
function DepartmentWalls({
  department,
  geometries,
}: {
  department: DepartmentArea;
  geometries: ReturnType<typeof useGeometries>;
}) {
  if (!department.enclosed) return null;

  const halfWidth = department.width / 2;
  const halfDepth = department.depth / 2;
  const thickness = 0.12;

  const walls = [
    // Back wall.
    { x: department.x, z: department.z - halfDepth, w: department.width, d: thickness },
    // Front wall.
    { x: department.x, z: department.z + halfDepth, w: department.width, d: thickness },
    // Left wall.
    { x: department.x - halfWidth, z: department.z, w: thickness, d: department.depth },
    // Right wall.
    { x: department.x + halfWidth, z: department.z, w: thickness, d: department.depth },
  ];

  return (
    <group>
      {walls.map((wall, index) => (
        <mesh
          key={index}
          geometry={geometries.box}
          position={[wall.x, department.height / 2, wall.z]}
          scale={[wall.w, department.height, wall.d]}
          castShadow
          receiveShadow
        >
          {department.glass ? (
            <meshPhysicalMaterial
              color="#7dd3fc"
              transparent
              opacity={0.14}
              roughness={0.05}
              metalness={0}
              transmission={0.6}
              thickness={0.4}
            />
          ) : (
            <meshStandardMaterial color="#2a303c" roughness={0.85} metalness={0.02} />
          )}
        </mesh>
      ))}

      {/* A solid base rail under the glass, so the partition reads as a wall. */}
      {department.glass && (
        <mesh
          geometry={geometries.box}
          position={[department.x, 0.35, department.z + halfDepth]}
          scale={[department.width, 0.7, thickness + 0.04]}
          castShadow
        >
          <meshStandardMaterial color="#232936" roughness={0.9} />
        </mesh>
      )}
    </group>
  );
}

/**
 * A desk with a monitor, a keyboard and a chair.
 */
function Desk({
  x,
  z,
  rotationY,
  accent,
  geometries,
  focused,
}: {
  x: number;
  z: number;
  rotationY: number;
  accent: string;
  geometries: ReturnType<typeof useGeometries>;
  focused: boolean;
}) {
  return (
    <group position={[x, 0, z]} rotation={[0, rotationY, 0]}>
      {/* Desktop */}
      <mesh
        geometry={geometries.box}
        position={[0, 0.74, 0]}
        scale={[1.7, 0.06, 0.85]}
        castShadow
        receiveShadow
      >
        <meshStandardMaterial color="#4b3f36" roughness={0.6} metalness={0.05} />
      </mesh>

      {/* Legs */}
      {[-0.75, 0.75].map((offset) => (
        <mesh
          key={offset}
          geometry={geometries.box}
          position={[offset, 0.37, 0]}
          scale={[0.06, 0.74, 0.7]}
          castShadow
        >
          <meshStandardMaterial color="#2b303a" roughness={0.5} metalness={0.6} />
        </mesh>
      ))}

      {/* Monitor */}
      <group position={[0, 0.78, -0.22]}>
        <mesh geometry={geometries.box} position={[0, 0.28, 0]} scale={[0.06, 0.24, 0.16]}>
          <meshStandardMaterial color="#1a1e26" roughness={0.4} metalness={0.4} />
        </mesh>
        <mesh geometry={geometries.box} position={[0, 0.56, 0]} scale={[0.62, 0.36, 0.04]}>
          <meshStandardMaterial color="#151920" roughness={0.35} metalness={0.3} />
        </mesh>
        {/* The screen itself, tinted with the department's accent colour. */}
        <mesh geometry={geometries.box} position={[0, 0.56, 0.022]} scale={[0.56, 0.3, 0.006]}>
          <meshStandardMaterial
            color={accent}
            emissive={accent}
            emissiveIntensity={focused ? 0.45 : 0.2}
            roughness={0.2}
          />
        </mesh>
      </group>

      {/* Keyboard */}
      <mesh geometry={geometries.box} position={[0, 0.79, 0.2]} scale={[0.5, 0.02, 0.16]}>
        <meshStandardMaterial color="#20252e" roughness={0.8} />
      </mesh>

      {/* Chair */}
      <group position={[0, 0, 0.72]}>
        <mesh
          geometry={geometries.cylinder}
          position={[0, 0.03, 0]}
          scale={[0.28, 0.03, 0.28]}
          castShadow
        >
          <meshStandardMaterial color="#1c2028" roughness={0.5} metalness={0.5} />
        </mesh>
        <mesh
          geometry={geometries.cylinder}
          position={[0, 0.24, 0]}
          scale={[0.05, 0.24, 0.05]}
          castShadow
        >
          <meshStandardMaterial color="#1c2028" roughness={0.5} metalness={0.5} />
        </mesh>
        <mesh
          geometry={geometries.box}
          position={[0, 0.48, 0]}
          scale={[0.46, 0.46, 0.07]}
          castShadow
        >
          <meshStandardMaterial color="#2f3644" roughness={0.85} />
        </mesh>
      </group>
    </group>
  );
}

/**
 * The conference room's table and chairs.
 */
function MeetingTable({ geometries }: { geometries: ReturnType<typeof useGeometries> }) {
  const chairs = [
    [-1.6, -1.1],
    [0, -1.1],
    [1.6, -1.1],
    [-1.6, 1.1],
    [0, 1.1],
    [1.6, 1.1],
    [-2.5, 0],
    [2.5, 0],
  ];

  return (
    <group position={[CONFERENCE_TABLE.x, 0, CONFERENCE_TABLE.z]}>
      <mesh
        geometry={geometries.box}
        position={[0, CONFERENCE_TABLE.height, 0]}
        scale={[CONFERENCE_TABLE.width, 0.08, CONFERENCE_TABLE.depth]}
        castShadow
        receiveShadow
      >
        <meshStandardMaterial color="#4b3f36" roughness={0.55} metalness={0.05} />
      </mesh>

      <mesh
        geometry={geometries.box}
        position={[0, CONFERENCE_TABLE.height / 2, 0]}
        scale={[0.7, CONFERENCE_TABLE.height, 1.0]}
        castShadow
      >
        <meshStandardMaterial color="#2b303a" roughness={0.5} metalness={0.6} />
      </mesh>

      {chairs.map(([x, z], index) => (
        <mesh
          key={index}
          geometry={geometries.box}
          position={[x, 0.45, z]}
          rotation={[0, z === 0 ? Math.PI / 2 : 0, 0]}
          scale={[0.44, 0.06, 0.44]}
          castShadow
        >
          <meshStandardMaterial color="#2f3644" roughness={0.85} />
        </mesh>
      ))}
    </group>
  );
}

/**
 * The whole office architecture.
 */
export function OfficeArchitecture({
  focusedDepartment,
  dimmedDepartments = [],
}: ArchitectureProps) {
  const geometries = useGeometries();

  const dimmed = useMemo(() => new Set(dimmedDepartments), [dimmedDepartments]);

  return (
    <group>
      {/* The building's ground slab */}
      <mesh
        geometry={geometries.plane}
        rotation={[-Math.PI / 2, 0, 0]}
        position={[0, 0, 0]}
        receiveShadow
      >
        <meshStandardMaterial color="#141821" roughness={0.9} metalness={0.02} />
      </mesh>

      {/* The outer walls */}
      {(
        [
          { x: 0, z: -OFFICE_BOUNDS.depth / 2, w: OFFICE_BOUNDS.width, d: OFFICE_BOUNDS.wallThickness },
          { x: 0, z: OFFICE_BOUNDS.depth / 2, w: OFFICE_BOUNDS.width, d: OFFICE_BOUNDS.wallThickness },
          { x: -OFFICE_BOUNDS.width / 2, z: 0, w: OFFICE_BOUNDS.wallThickness, d: OFFICE_BOUNDS.depth },
          { x: OFFICE_BOUNDS.width / 2, z: 0, w: OFFICE_BOUNDS.wallThickness, d: OFFICE_BOUNDS.depth },
        ] as const
      ).map((wall, index) => (
        <mesh
          key={index}
          geometry={geometries.box}
          position={[wall.x, OFFICE_BOUNDS.wallHeight / 2, wall.z]}
          scale={[wall.w, OFFICE_BOUNDS.wallHeight, wall.d]}
          castShadow
          receiveShadow
        >
          <meshStandardMaterial color="#232936" roughness={0.9} metalness={0.02} />
        </mesh>
      ))}

      {/* Departments */}
      {DEPARTMENTS.map((department) => {
        const isDimmed = dimmed.has(department.id);
        const isFocused = focusedDepartment === department.id;

        return (
          <group key={department.id} visible={!isDimmed}>
            <DepartmentFloor department={department} geometries={geometries} />
            <DepartmentWalls department={department} geometries={geometries} />

            {/* The department's accent strip along the front edge. */}
            <mesh
              geometry={geometries.box}
              position={[department.x, 0.04, department.z + department.depth / 2 - 0.3]}
              scale={[department.width - 1, 0.03, 0.08]}
            >
              <meshStandardMaterial
                color={department.accent}
                emissive={department.accent}
                emissiveIntensity={isFocused ? 1.1 : 0.35}
                roughness={0.4}
              />
            </mesh>

            {department.id === "conference" ? (
              <MeetingTable geometries={geometries} />
            ) : (
              desksFor(department).map((desk, index) => (
                <Desk
                  key={index}
                  x={desk.x}
                  z={desk.z}
                  rotationY={desk.rotationY}
                  accent={department.accent}
                  geometries={geometries}
                  focused={isFocused}
                />
              ))
            )}

            {/* A ceiling light panel over each department. */}
            <mesh
              geometry={geometries.box}
              position={[department.x, department.height - 0.12, department.z]}
              scale={[department.width - 2, 0.06, department.depth - 2]}
            >
              <meshStandardMaterial
                color="#e8eef7"
                emissive="#e8eef7"
                emissiveIntensity={isFocused ? 0.9 : 0.45}
                roughness={0.6}
              />
            </mesh>
          </group>
        );
      })}
    </group>
  );
}
