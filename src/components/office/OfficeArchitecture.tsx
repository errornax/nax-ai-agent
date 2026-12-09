"use client";

import {
  DEPARTMENTS,
  OFFICE_BOUNDS,
  desksFor,
  type DepartmentArea,
} from "@/lib/office/floor-plan";
import type { OfficeGeometries, OfficeMaterials } from "@/lib/office/geometry";
import {
  Boardroom,
  BreakArea,
  CollaborationArea,
  Desk,
  OfficeChair,
  PottedPlant,
  Reception,
} from "@/components/office/OfficeFurniture";

interface ArchitectureProps {
  geometries: OfficeGeometries;
  materials: OfficeMaterials;
  /** The department the camera is focused on, if any. */
  focusedDepartment?: string | null;
  /** Departments that are dimmed because another is focused. */
  dimmedDepartments?: string[];
  /**
   * Whether the roof is removed.
   *
   * A real building has a ceiling, but a ceiling hides everything when the
   * camera looks down on the floor plate. In the cutaway the ceilings and
   * the walls nearest the camera are hidden, the way an architectural model
   * is shown.
   */
  cutaway?: boolean;
  /**
   * Whether the walls nearest the camera are dropped to the base rail.
   *
   * This is separate from the roof: when the camera walks into a room, the
   * wall between the camera and the room still hides everything, even
   * though the ceiling is back.
   */
  openWalls?: boolean;
}

/**
 * The office architecture.
 *
 * A premium contemporary interior: a warm stone floor, plaster walls with a
 * glazed band along the windowed side, oak and metal furniture, and a
 * suspended ceiling with warm light panels.
 *
 * Every department is distinguishable by its furniture, its signage colour
 * and its name on the wall. The scene is entirely procedural — no textures
 * and no model files are downloaded.
 */

/**
 * The floor of one department.
 */
function DepartmentFloor({
  department,
  geometries,
  materials,
}: {
  department: DepartmentArea;
  geometries: OfficeGeometries;
  materials: OfficeMaterials;
}) {
  return (
    <mesh
      geometry={geometries.plane}
      rotation={[-Math.PI / 2, 0, 0]}
      position={[department.x, 0.012, department.z]}
      scale={[department.width, department.depth, 1]}
      receiveShadow
    >
      <primitive
        object={department.kind === "lounge" || department.kind === "reception"
          ? materials.stone
          : materials.stoneInset}
        attach="material"
      />
    </mesh>
  );
}

/**
 * The walls of one department.
 *
 * A solid plaster wall on the outside, and a glazed partition with a solid
 * base rail inside, so the office reads as a real floor plate rather than
 * a grid of boxes.
 */
function DepartmentWalls({
  department,
  geometries,
  materials,
  openWalls = false,
}: {
  department: DepartmentArea;
  geometries: OfficeGeometries;
  materials: OfficeMaterials;
  openWalls?: boolean;
}) {
  if (!department.enclosed) return null;

  const halfWidth = department.width / 2;
  const halfDepth = department.depth / 2;
  const thickness = 0.14;
  const railHeight = 0.85;

  const walls = [
    { x: department.x, z: department.z - halfDepth, w: department.width, d: thickness },
    { x: department.x, z: department.z + halfDepth, w: department.width, d: thickness },
    { x: department.x - halfWidth, z: department.z, w: thickness, d: department.depth },
    { x: department.x + halfWidth, z: department.z, w: thickness, d: department.depth },
  ];

  // In the cutaway the two walls nearest the camera are dropped to the
  // height of the base rail, so the room is open to view while the plan
  // still reads as a set of rooms.
  const isNear = (wall: { x: number; z: number }) =>
    openWalls && (wall.z > department.z || wall.x > department.x);

  return (
    <group>
      {walls.map((wall, index) => (
        <group key={index}>
          {/* The solid base rail. */}
          <mesh
            geometry={geometries.box}
            position={[wall.x, railHeight / 2, wall.z]}
            scale={[wall.w, railHeight, wall.d]}
            castShadow
            receiveShadow
          >
            <primitive object={materials.plaster} attach="material" />
          </mesh>

          {isNear(wall) ? null : department.glass ? (
            <>
              {/* The glazed band above the rail. */}
              <mesh
                geometry={geometries.box}
                position={[wall.x, railHeight + (department.height - railHeight) / 2, wall.z]}
                scale={[wall.w, department.height - railHeight, wall.d * 0.4]}
              >
                <primitive object={materials.glass} attach="material" />
              </mesh>
              {/* The metal frame at the head of the glass. */}
              <mesh
                geometry={geometries.box}
                position={[wall.x, department.height - 0.06, wall.z]}
                scale={[wall.w, 0.12, wall.d]}
              >
                <primitive object={materials.metalDark} attach="material" />
              </mesh>
            </>
          ) : (
            /* A solid plaster wall, with a shadow gap at the top. */
            <mesh
              geometry={geometries.box}
              position={[wall.x, railHeight + (department.height - railHeight) / 2, wall.z]}
              scale={[wall.w, department.height - railHeight, wall.d]}
              castShadow
              receiveShadow
            >
              <primitive object={materials.plaster} attach="material" />
            </mesh>
          )}
        </group>
      ))}

      {/* The department's name plate on the front wall. */}
      <group position={[department.x, 2.15, department.z + halfDepth + 0.02]}>
        <mesh geometry={geometries.box} scale={[Math.min(3.4, department.width - 2), 0.42, 0.04]}>
          <primitive object={materials.oakDark} attach="material" />
        </mesh>
        <mesh geometry={geometries.box} position={[0, 0, 0.025]} scale={[Math.min(3.2, department.width - 2.2), 0.3, 0.02]}>
          <meshStandardMaterial
            color={department.accent}
            emissive={department.accent}
            emissiveIntensity={0.2}
            roughness={0.55}
          />
        </mesh>
      </group>
    </group>
  );
}

/**
 * The ceiling of one department, with a warm light panel.
 */
function DepartmentCeiling({
  department,
  geometries,
  materials,
  focused,
  cutaway = false,
}: {
  department: DepartmentArea;
  geometries: OfficeGeometries;
  materials: OfficeMaterials;
  focused: boolean;
  cutaway?: boolean;
}) {
  return (
    <group>
      {/* Everything that hangs at ceiling level is removed in the cutaway.
          A ceiling, a light panel and an accent wash all sit between an
          overhead camera and the room below, so they would hide the desks
          and the people. With the roof off, the rooms are lit by the
          scene's own lights instead. */}
      {!cutaway && (
        <>
          <mesh
            geometry={geometries.box}
            position={[department.x, department.height + 0.06, department.z]}
            scale={[department.width, 0.12, department.depth]}
          >
            <primitive object={materials.ceiling} attach="material" />
          </mesh>

          {/* Recessed light panels. */}
          {[-1, 1].map((row) => (
            <mesh
              key={row}
              geometry={geometries.box}
              position={[department.x, department.height - 0.04, department.z + row * (department.depth / 4)]}
              scale={[department.width - 2.4, 0.05, 0.5]}
            >
              <primitive object={materials.lamp} attach="material" />
            </mesh>
          ))}

          {/* The department's accent cove: a slim lit reveal around the
              edge of the ceiling, which is how an accent is built into a
              real ceiling. It reads as a warm line of light rather than a
              coloured lid over the room. */}
          {[-1, 1].map((side) => (
            <mesh
              key={side}
              geometry={geometries.box}
              position={[
                department.x,
                department.height - 0.1,
                department.z + side * (department.depth / 2 - 0.22),
              ]}
              scale={[department.width - 1.4, 0.06, 0.12]}
            >
              <meshStandardMaterial
                color={department.accent}
                emissive={department.accent}
                emissiveIntensity={focused ? 0.9 : 0.35}
                roughness={0.7}
              />
            </mesh>
          ))}
        </>
      )}
    </group>
  );
}

/**
 * The whole office architecture.
 */
export function OfficeArchitecture({
  geometries,
  materials,
  focusedDepartment,
  dimmedDepartments = [],
  cutaway = false,
  openWalls = false,
}: ArchitectureProps) {
  const dimmed = new Set(dimmedDepartments);

  const halfWidth = OFFICE_BOUNDS.width / 2;
  const halfDepth = OFFICE_BOUNDS.depth / 2;
  const mullionCount = Math.max(4, Math.round((OFFICE_BOUNDS.width - 2) / 2.2));
  const mullionSpan = (mullionCount - 1) * 2.05;

  // In the cutaway the outer walls are reduced to a low parapet. The rooms
  // stay enclosed as a plan, but an overhead camera can see into them.
  const outerWallHeight = cutaway || openWalls ? 0.9 : OFFICE_BOUNDS.wallHeight;

  return (
    <group>
      {/* ---- The building shell ---- */}
      <mesh
        geometry={geometries.plane}
        rotation={[-Math.PI / 2, 0, 0]}
        position={[0, 0, 0]}
        scale={[OFFICE_BOUNDS.width, OFFICE_BOUNDS.depth, 1]}
        receiveShadow
      >
        <primitive object={materials.stone} attach="material" />
      </mesh>

      {/* The outer walls. The north wall is glazed, which is where the
          daylight comes from. */}
      <mesh
        geometry={geometries.box}
        position={[0, outerWallHeight / 2, -halfDepth]}
        scale={[OFFICE_BOUNDS.width, outerWallHeight, OFFICE_BOUNDS.wallThickness]}
        castShadow
        receiveShadow
      >
        <primitive object={materials.plaster} attach="material" />
      </mesh>

      {/* The window band along the north wall. It needs a full-height
          wall to sit in, so it is omitted in the cutaway. */}
      {!cutaway && (
        <>
          <mesh
            geometry={geometries.box}
            position={[0, 2.1, -halfDepth + 0.02]}
            scale={[OFFICE_BOUNDS.width - 3, 2.1, 0.06]}
          >
            <primitive object={materials.glass} attach="material" />
          </mesh>
          {Array.from({ length: mullionCount }, (_, index) => (
            <mesh
              key={index}
              geometry={geometries.box}
              position={[-mullionSpan / 2 + index * 2.05, 2.1, -halfDepth + 0.04]}
              scale={[0.08, 2.1, 0.08]}
            >
              <primitive object={materials.metalDark} attach="material" />
            </mesh>
          ))}
        </>
      )}

      {/* The other three walls. */}
      <mesh
        geometry={geometries.box}
        position={[0, outerWallHeight / 2, halfDepth]}
        scale={[OFFICE_BOUNDS.width, outerWallHeight, OFFICE_BOUNDS.wallThickness]}
        castShadow
        receiveShadow
      >
        <primitive object={materials.plaster} attach="material" />
      </mesh>
      <mesh
        geometry={geometries.box}
        position={[-halfWidth, outerWallHeight / 2, 0]}
        scale={[OFFICE_BOUNDS.wallThickness, outerWallHeight, OFFICE_BOUNDS.depth]}
        castShadow
        receiveShadow
      >
        <primitive object={materials.plaster} attach="material" />
      </mesh>
      <mesh
        geometry={geometries.box}
        position={[halfWidth, outerWallHeight / 2, 0]}
        scale={[OFFICE_BOUNDS.wallThickness, outerWallHeight, OFFICE_BOUNDS.depth]}
        castShadow
        receiveShadow
      >
        <primitive object={materials.plaster} attach="material" />
      </mesh>

      {/* The ceiling over the whole building. It is removed in the cutaway
          so the floor plate is visible from above. */}
      {!cutaway && (
        <mesh
          geometry={geometries.box}
          position={[0, OFFICE_BOUNDS.wallHeight + 0.12, 0]}
          scale={[OFFICE_BOUNDS.width, 0.12, OFFICE_BOUNDS.depth]}
        >
          <primitive object={materials.ceiling} attach="material" />
        </mesh>
      )}

      {/* ---- The departments ---- */}
      {DEPARTMENTS.map((department) => {
        const isDimmed = dimmed.has(department.id);
        const isFocused = focusedDepartment === department.id;

        return (
          <group key={department.id} visible={!isDimmed}>
            <DepartmentFloor
              department={department}
              geometries={geometries}
              materials={materials}
            />
            <DepartmentWalls
              department={department}
              geometries={geometries}
              materials={materials}
              openWalls={openWalls}
            />
            <DepartmentCeiling
              department={department}
              geometries={geometries}
              materials={materials}
              focused={isFocused}
              cutaway={cutaway}
            />

            {department.id === "boardroom" && (
              <Boardroom geometries={geometries} materials={materials} focused={isFocused} />
            )}

            {department.id === "reception" && (
              <Reception geometries={geometries} materials={materials} focused={isFocused} />
            )}

            {department.id === "break_area" && (
              <BreakArea geometries={geometries} materials={materials} />
            )}

            {department.id === "collaboration" && (
              <CollaborationArea geometries={geometries} materials={materials} />
            )}

            {/* The desks of an ordinary department. */}
            {(department.kind === "workspace" && department.id !== "executive") &&
              desksFor(department).map((desk, index) => (
                <Desk
                  key={index}
                  geometries={geometries}
                  materials={materials}
                  x={desk.x}
                  z={desk.z}
                  rotationY={desk.rotationY}
                  accent={department.accent}
                  focused={isFocused}
                />
              ))}

            {/* The executive's desk is larger and faces the window. */}
            {department.id === "executive" &&
              desksFor(department).map((desk) => (
                <group key="exec">
                  <Desk
                    geometries={geometries}
                    materials={materials}
                    x={desk.x}
                    z={desk.z}
                    rotationY={desk.rotationY}
                    accent={department.accent}
                    focused={isFocused}
                  />
                  {/* Two guest chairs. They are seating, not workstations. */}
                  {[-0.75, 0.75].map((offset) => (
                    <OfficeChair
                      key={offset}
                      geometries={geometries}
                      materials={materials}
                      position={[desk.x + offset, 0, desk.z + 1.55]}
                      rotationY={Math.PI}
                      fabric="fabric"
                    />
                  ))}
                </group>
              ))}

            {/* A plant in the corner of every department. */}
            <PottedPlant
              geometries={geometries}
              materials={materials}
              position={[
                department.x + department.width / 2 - 0.9,
                0,
                department.z + department.depth / 2 - 0.9,
              ]}
              scale={0.85}
            />
          </group>
        );
      })}

      {/* ---- The entrance ---- */}
      <group>
        <mesh
          geometry={geometries.box}
          position={[0, 1.55, halfDepth - 0.08]}
          scale={[2.6, 2.5, 0.08]}
        >
          <primitive object={materials.glass} attach="material" />
        </mesh>
      </group>
    </group>
  );
}
