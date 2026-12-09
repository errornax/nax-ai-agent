"use client";

import { useMemo } from "react";
import {
  BOARDROOM_TABLE,
  COFFEE_COUNTER,
  DEPARTMENT_BY_ID,
  RECEPTION_DESK,
  type DepartmentArea,
} from "@/lib/office/floor-plan";
import { NATIONAL_GREEN } from "@/lib/office/palette";
import type { OfficeGeometries, OfficeMaterials } from "@/lib/office/geometry";

interface FurnitureProps {
  geometries: OfficeGeometries;
  materials: OfficeMaterials;
  /** The department the furniture belongs to. */
  department?: DepartmentArea;
  /** Whether the department is currently focused. */
  focused?: boolean;
}

/**
 * A single office desk: an oak top on a metal frame, with a monitor, a
 * keyboard, a chair and a small personal plant.
 */
export function Desk({
  geometries,
  materials,
  x,
  z,
  rotationY = 0,
  accent,
  focused = false,
}: {
  geometries: OfficeGeometries;
  materials: OfficeMaterials;
  x: number;
  z: number;
  rotationY?: number;
  accent: string;
  focused?: boolean;
}) {
  return (
    <group position={[x, 0, z]} rotation={[0, rotationY, 0]}>
      {/* The desktop. */}
      <mesh
        geometry={geometries.box}
        position={[0, 0.74, 0]}
        scale={[1.8, 0.055, 0.9]}
        castShadow
        receiveShadow
      >
        <primitive object={materials.oak} attach="material" />
      </mesh>

      {/* The modesty panel at the back of the desk. */}
      <mesh
        geometry={geometries.box}
        position={[0, 0.46, -0.4]}
        scale={[1.7, 0.5, 0.03]}
        castShadow
      >
        <primitive object={materials.oakDark} attach="material" />
      </mesh>

      {/* The frame: two end legs and a rail. */}
      {[-0.82, 0.82].map((offset) => (
        <mesh
          key={offset}
          geometry={geometries.box}
          position={[offset, 0.36, 0]}
          scale={[0.05, 0.72, 0.8]}
          castShadow
        >
          <primitive object={materials.metalDark} attach="material" />
        </mesh>
      ))}
      <mesh
        geometry={geometries.box}
        position={[0, 0.12, -0.3]}
        scale={[1.6, 0.04, 0.04]}
      >
        <primitive object={materials.metalDark} attach="material" />
      </mesh>

      {/* The monitor. */}
      <group position={[0, 0.77, -0.26]}>
        <mesh geometry={geometries.box} position={[0, 0.13, 0]} scale={[0.05, 0.2, 0.14]} castShadow>
          <primitive object={materials.metalDark} attach="material" />
        </mesh>
        <mesh geometry={geometries.box} position={[0, 0.13, 0]} scale={[0.24, 0.02, 0.16]}>
          <primitive object={materials.metalDark} attach="material" />
        </mesh>
        <mesh geometry={geometries.box} position={[0, 0.42, 0]} scale={[0.66, 0.4, 0.035]} castShadow>
          <primitive object={materials.charcoal} attach="material" />
        </mesh>
        {/* The screen, glowing softly in the department's colour. */}
        <mesh geometry={geometries.box} position={[0, 0.42, 0.02]} scale={[0.6, 0.34, 0.006]}>
          <meshStandardMaterial
            color={accent}
            emissive={accent}
            emissiveIntensity={focused ? 0.42 : 0.22}
            roughness={0.3}
          />
        </mesh>
      </group>

      {/* The keyboard and a mouse. */}
      <mesh geometry={geometries.box} position={[0, 0.78, 0.22]} scale={[0.46, 0.016, 0.15]}>
        <primitive object={materials.charcoal} attach="material" />
      </mesh>
      <mesh geometry={geometries.sphere} position={[0.32, 0.79, 0.22]} scale={[0.035, 0.02, 0.05]}>
        <primitive object={materials.charcoal} attach="material" />
      </mesh>

      {/* A small personal plant on the desk. */}
      <group position={[-0.72, 0.77, -0.3]}>
        <mesh geometry={geometries.cylinder} position={[0, 0.06, 0]} scale={[0.07, 0.12, 0.07]}>
          <primitive object={materials.plantPot} attach="material" />
        </mesh>
        <mesh geometry={geometries.sphere} position={[0, 0.18, 0]} scale={[0.1, 0.11, 0.1]}>
          <primitive object={materials.plant} attach="material" />
        </mesh>
      </group>

      {/* The chair. */}
      <OfficeChair geometries={geometries} materials={materials} position={[0, 0, 0.78]} />
    </group>
  );
}

/**
 * A task chair: a padded seat, a padded back, and a five-star base.
 */
export function OfficeChair({
  geometries,
  materials,
  position,
  rotationY = 0,
  fabric = "fabricDark",
}: {
  geometries: OfficeGeometries;
  materials: OfficeMaterials;
  position: [number, number, number];
  rotationY?: number;
  fabric?: "fabric" | "fabricDark";
}) {
  const upholstery = materials[fabric];

  return (
    <group position={position} rotation={[0, rotationY, 0]}>
      {/* The seat. */}
      <mesh
        geometry={geometries.box}
        position={[0, 0.46, 0]}
        scale={[0.48, 0.07, 0.46]}
        castShadow
      >
        <primitive object={upholstery} attach="material" />
      </mesh>

      {/* The back. */}
      <mesh
        geometry={geometries.box}
        position={[0, 0.74, -0.2]}
        rotation={[-0.12, 0, 0]}
        scale={[0.46, 0.5, 0.06]}
        castShadow
      >
        <primitive object={upholstery} attach="material" />
      </mesh>

      {/* The column and the base. */}
      <mesh geometry={geometries.cylinder} position={[0, 0.24, 0]} scale={[0.035, 0.36, 0.035]} castShadow>
        <primitive object={materials.metalDark} attach="material" />
      </mesh>
      {Array.from({ length: 5 }, (_, index) => (
        <mesh
          key={index}
          geometry={geometries.box}
          position={[Math.cos((index / 5) * Math.PI * 2) * 0.14, 0.06, Math.sin((index / 5) * Math.PI * 2) * 0.14]}
          rotation={[0, -(index / 5) * Math.PI * 2, 0]}
          scale={[0.28, 0.035, 0.05]}
          castShadow
        >
          <primitive object={materials.metalDark} attach="material" />
        </mesh>
      ))}
    </group>
  );
}

/**
 * The boardroom: an oak table, six chairs, a presentation screen and a credenza.
 * There is no personal workstation.
 */
export function Boardroom({
  geometries,
  materials,
  focused = false,
}: {
  geometries: OfficeGeometries;
  materials: OfficeMaterials;
  focused?: boolean;
}) {
  const chairs = [
    { x: -1.05, z: -0.95, r: 0 },
    { x: 0, z: -0.95, r: 0 },
    { x: 1.05, z: -0.95, r: 0 },
    { x: -1.05, z: 0.95, r: Math.PI },
    { x: 0, z: 0.95, r: Math.PI },
    { x: 1.05, z: 0.95, r: Math.PI },
  ];

  return (
    <group position={[BOARDROOM_TABLE.x, 0, BOARDROOM_TABLE.z]}>
      {/* The table top. */}
      <mesh
        geometry={geometries.box}
        position={[0, BOARDROOM_TABLE.height, 0]}
        scale={[BOARDROOM_TABLE.width, 0.07, BOARDROOM_TABLE.depth]}
        castShadow
        receiveShadow
      >
        <primitive object={materials.oak} attach="material" />
      </mesh>

      {/* The two solid oak plinths. */}
      {[-1.5, 1.5].map((offset) => (
        <mesh
          key={offset}
          geometry={geometries.box}
          position={[offset, BOARDROOM_TABLE.height / 2, 0]}
          scale={[0.5, BOARDROOM_TABLE.height, 1.2]}
          castShadow
        >
          <primitive object={materials.oakDark} attach="material" />
        </mesh>
      ))}

      {/* The presentation screen on the north wall. */}
      <group position={[0, 1.7, -1.7]}>
        <mesh geometry={geometries.box} scale={[2.4, 1.2, 0.05]} castShadow>
          <primitive object={materials.charcoal} attach="material" />
        </mesh>
        <mesh geometry={geometries.box} position={[0, 0, 0.03]} scale={[2.2, 1.05, 0.01]}>
          <meshStandardMaterial
            color={NATIONAL_GREEN}
            emissive={NATIONAL_GREEN}
            emissiveIntensity={focused ? 0.5 : 0.3}
            roughness={0.3}
          />
        </mesh>
      </group>

      {/* A credenza along the side wall. */}
      <group position={[-1.85, 0, 0]}>
        <mesh geometry={geometries.box} position={[0, 0.42, 0]} scale={[0.42, 0.84, 1.6]} castShadow>
          <primitive object={materials.oakDark} attach="material" />
        </mesh>
      </group>

      {/* The chairs. */}
      {chairs.map((chair, index) => (
        <OfficeChair
          key={index}
          geometries={geometries}
          materials={materials}
          position={[chair.x, 0, chair.z]}
          rotationY={chair.r}
          fabric="fabric"
        />
      ))}

      {/* Table settings: a carafe and two glasses at each place. */}
      {[-0.9, 0.9].map((offset) => (
        <group key={offset} position={[offset, BOARDROOM_TABLE.height + 0.04, 0]}>
          <mesh geometry={geometries.cylinder} position={[0, 0.09, 0]} scale={[0.035, 0.18, 0.035]}>
            <primitive object={materials.glass} attach="material" />
          </mesh>
          {[-0.13, 0.13].map((glass) => (
            <mesh
              key={glass}
              geometry={geometries.cylinder}
              position={[glass, 0.04, 0]}
              scale={[0.03, 0.08, 0.03]}
            >
              <primitive object={materials.glass} attach="material" />
            </mesh>
          ))}
        </group>
      ))}
    </group>
  );
}

/**
 * The reception area: a curved oak counter, the company name on the wall
 * behind it, a waiting bench and a rug.
 */
export function Reception({
  geometries,
  materials,
  focused = false,
}: {
  geometries: OfficeGeometries;
  materials: OfficeMaterials;
  focused?: boolean;
}) {
  return (
    <group>
      {/* The counter. */}
      <group position={[RECEPTION_DESK.x, 0, RECEPTION_DESK.z]}>
        <mesh
          geometry={geometries.box}
          position={[0, RECEPTION_DESK.height / 2, 0]}
          scale={[RECEPTION_DESK.width, RECEPTION_DESK.height, RECEPTION_DESK.depth]}
          castShadow
          receiveShadow
        >
          <primitive object={materials.oak} attach="material" />
        </mesh>
        {/* The stone counter top. */}
        <mesh
          geometry={geometries.box}
          position={[0, RECEPTION_DESK.height + 0.03, 0]}
          scale={[RECEPTION_DESK.width + 0.16, 0.06, RECEPTION_DESK.depth + 0.16]}
          castShadow
        >
          <primitive object={materials.stone} attach="material" />
        </mesh>
        {/* A dark reveal under the top, which is what makes a counter look
            built rather than stacked. */}
        <mesh
          geometry={geometries.box}
          position={[0, RECEPTION_DESK.height - 0.12, 0]}
          scale={[RECEPTION_DESK.width + 0.02, 0.05, RECEPTION_DESK.depth + 0.02]}
        >
          <primitive object={materials.oakDark} attach="material" />
        </mesh>
      </group>

      {/* The company mark on the north side of the lobby, behind the counter. */}
      <group position={[RECEPTION_DESK.x, 0, RECEPTION_DESK.z - 1.05]}>
        <mesh geometry={geometries.box} position={[0, 1.55, 0]} scale={[3.2, 1.7, 0.1]} castShadow>
          <primitive object={materials.plaster} attach="material" />
        </mesh>
        {/* The company mark: a green panel with an oak frame. */}
        <mesh geometry={geometries.box} position={[0, 1.65, 0.07]} scale={[1.5, 0.9, 0.04]}>
          <meshStandardMaterial
            color={NATIONAL_GREEN}
            emissive={NATIONAL_GREEN}
            emissiveIntensity={focused ? 0.35 : 0.14}
            roughness={0.5}
          />
        </mesh>
        <mesh geometry={geometries.box} position={[0, 1.65, 0.1]} scale={[1.66, 1.04, 0.02]}>
          <primitive object={materials.oakDark} attach="material" />
        </mesh>
      </group>

      {/* The waiting bench. */}
      <group position={[RECEPTION_DESK.x - 2.3, 0, RECEPTION_DESK.z + 1.45]}>
        <mesh geometry={geometries.box} position={[0, 0.4, 0]} scale={[1.6, 0.16, 0.62]} castShadow>
          <primitive object={materials.fabric} attach="material" />
        </mesh>
        <mesh geometry={geometries.box} position={[0, 0.66, -0.26]} scale={[1.6, 0.46, 0.1]} castShadow>
          <primitive object={materials.fabric} attach="material" />
        </mesh>
        {[-0.7, 0.7].map((offset) => (
          <mesh
            key={offset}
            geometry={geometries.box}
            position={[offset, 0.2, 0]}
            scale={[0.08, 0.36, 0.52]}
            castShadow
          >
            <primitive object={materials.oakDark} attach="material" />
          </mesh>
        ))}
      </group>

      {/* A rug to soften the lobby floor. */}
      <mesh
        geometry={geometries.plane}
        rotation={[-Math.PI / 2, 0, 0]}
        position={[RECEPTION_DESK.x, 0.012, RECEPTION_DESK.z + 0.85]}
        scale={[4.4, 1.7, 1]}
        receiveShadow
      >
        <primitive object={materials.rug} attach="material" />
      </mesh>

      {/* Two planters inside the reception. */}
      {[-3.4, 3.4].map((offset) => (
        <group key={offset} position={[RECEPTION_DESK.x + offset, 0, RECEPTION_DESK.z + 1.55]}>
          <mesh geometry={geometries.cylinder} position={[0, 0.22, 0]} scale={[0.22, 0.4, 0.22]} castShadow>
            <primitive object={materials.plantPot} attach="material" />
          </mesh>
          <mesh geometry={geometries.sphere} position={[0, 0.58, 0]} scale={[0.28, 0.32, 0.28]} castShadow>
            <primitive object={materials.plant} attach="material" />
          </mesh>
        </group>
      ))}
    </group>
  );
}

/**
 * The break area: a coffee counter, a run of low tables, comfortable lounge
 * chairs and a rug.
 */
export function BreakArea({
  geometries,
  materials,
}: {
  geometries: OfficeGeometries;
  materials: OfficeMaterials;
}) {
  const area = DEPARTMENT_BY_ID.break_area;

  return (
    <group>
      {/* The coffee counter. No computer. */}
      <group position={[COFFEE_COUNTER.x, 0, COFFEE_COUNTER.z]}>
        <mesh
          geometry={geometries.box}
          position={[0, COFFEE_COUNTER.height / 2, 0]}
          scale={[COFFEE_COUNTER.width, COFFEE_COUNTER.height, COFFEE_COUNTER.depth]}
          castShadow
        >
          <primitive object={materials.oakDark} attach="material" />
        </mesh>
        <mesh
          geometry={geometries.box}
          position={[0, COFFEE_COUNTER.height + 0.03, 0]}
          scale={[COFFEE_COUNTER.width + 0.12, 0.06, COFFEE_COUNTER.depth + 0.12]}
          castShadow
        >
          <primitive object={materials.stone} attach="material" />
        </mesh>
        {/* A coffee machine and a stack of cups. */}
        <mesh geometry={geometries.box} position={[-0.45, COFFEE_COUNTER.height + 0.22, 0]} scale={[0.38, 0.36, 0.3]} castShadow>
          <primitive object={materials.charcoal} attach="material" />
        </mesh>
        <mesh geometry={geometries.cylinder} position={[0.5, COFFEE_COUNTER.height + 0.1, 0]} scale={[0.06, 0.14, 0.06]}>
          <primitive object={materials.plaster} attach="material" />
        </mesh>
      </group>

      <mesh
        geometry={geometries.plane}
        rotation={[-Math.PI / 2, 0, 0]}
        position={[area.x, 0.012, area.z + 0.45]}
        scale={[area.width - 1.4, area.depth - 1.6, 1]}
        receiveShadow
      >
        <primitive object={materials.rug} attach="material" />
      </mesh>

      <group position={[area.x, 0, area.z + 0.55]}>
        <mesh geometry={geometries.shortCylinder} position={[0, 0.38, 0]} scale={[0.48, 0.05, 0.48]} castShadow receiveShadow>
          <primitive object={materials.oak} attach="material" />
        </mesh>
        <mesh geometry={geometries.cylinder} position={[0, 0.19, 0]} scale={[0.05, 0.34, 0.05]} castShadow>
          <primitive object={materials.metalDark} attach="material" />
        </mesh>
        <mesh geometry={geometries.cylinder} position={[0.16, 0.44, 0.08]} scale={[0.035, 0.045, 0.035]}>
          <primitive object={materials.plaster} attach="material" />
        </mesh>
      </group>

      {[
        { x: area.x - 0.85, z: area.z + 0.15, r: 0.6 },
        { x: area.x + 0.85, z: area.z + 1.05, r: -2.4 },
      ].map((chair, index) => (
        <group key={index} position={[chair.x, 0, chair.z]} rotation={[0, chair.r, 0]}>
          <mesh geometry={geometries.box} position={[0, 0.36, 0]} scale={[0.64, 0.16, 0.62]} castShadow>
            <primitive object={materials.seatingTeal ?? materials.fabricDark} attach="material" />
          </mesh>
          <mesh geometry={geometries.box} position={[0, 0.62, -0.24]} rotation={[-0.16, 0, 0]} scale={[0.62, 0.5, 0.1]} castShadow>
            <primitive object={materials.seatingTeal ?? materials.fabricDark} attach="material" />
          </mesh>
          {[-0.26, 0.26].map((offset) => (
            <mesh
              key={offset}
              geometry={geometries.box}
              position={[offset, 0.16, 0]}
              scale={[0.05, 0.3, 0.52]}
              castShadow
            >
              <primitive object={materials.oakDark} attach="material" />
            </mesh>
          ))}
        </group>
      ))}
    </group>
  );
}

/**
 * The collaboration area: round tables with chairs, where people work
 * through problems together.
 */
export function CollaborationArea({
  geometries,
  materials,
}: {
  geometries: OfficeGeometries;
  materials: OfficeMaterials;
}) {
  const area = DEPARTMENT_BY_ID.collaboration;

  return (
    <group position={[area.x, 0, area.z]}>
      <mesh
        geometry={geometries.plane}
        rotation={[-Math.PI / 2, 0, 0]}
        position={[0, 0.012, 0]}
        scale={[area.width - 0.8, area.depth - 0.8, 1]}
        receiveShadow
      >
        <primitive object={materials.rug} attach="material" />
      </mesh>

      <mesh geometry={geometries.shortCylinder} position={[0, 0.73, 0]} scale={[0.85, 0.06, 0.85]} castShadow receiveShadow>
        <primitive object={materials.oak} attach="material" />
      </mesh>
      <mesh geometry={geometries.cylinder} position={[0, 0.36, 0]} scale={[0.07, 0.68, 0.07]} castShadow>
        <primitive object={materials.metalDark} attach="material" />
      </mesh>
      <mesh geometry={geometries.cylinder} position={[0, 0.035, 0]} scale={[0.32, 0.05, 0.32]}>
        <primitive object={materials.metalDark} attach="material" />
      </mesh>

      {[0, 1, 2, 3].map((seat) => {
        const angle = (seat / 4) * Math.PI * 2 + 0.4;
        return (
          <OfficeChair
            key={seat}
            geometries={geometries}
            materials={materials}
            position={[Math.cos(angle) * 1.15, 0, Math.sin(angle) * 1.15]}
            rotationY={-angle + Math.PI / 2}
            fabric="fabric"
          />
        );
      })}
    </group>
  );
}

/**
 * A tall plant, used to soften corners and fill the lobby.
 */
export function PottedPlant({
  geometries,
  materials,
  position,
  scale = 1,
}: {
  geometries: OfficeGeometries;
  materials: OfficeMaterials;
  position: [number, number, number];
  scale?: number;
}) {
  const leaves = useMemo(
    () =>
      Array.from({ length: 7 }, (_, index) => {
        const angle = (index / 7) * Math.PI * 2;
        return {
          angle,
          radius: 0.16 + (index % 3) * 0.05,
          height: 0.55 + (index % 4) * 0.14,
          tilt: 0.5 + (index % 3) * 0.22,
        };
      }),
    [],
  );

  return (
    <group position={position} scale={scale}>
      <mesh
        geometry={geometries.cylinder}
        position={[0, 0.24, 0]}
        scale={[0.28, 0.48, 0.28]}
        castShadow
        receiveShadow
      >
        <primitive object={materials.plantPot} attach="material" />
      </mesh>
      <mesh geometry={geometries.cylinder} position={[0, 0.52, 0]} scale={[0.04, 0.4, 0.04]}>
        <primitive object={materials.oakDark} attach="material" />
      </mesh>
      {leaves.map((leaf, index) => (
        <mesh
          key={index}
          geometry={geometries.sphere}
          position={[
            Math.cos(leaf.angle) * leaf.radius,
            leaf.height,
            Math.sin(leaf.angle) * leaf.radius,
          ]}
          scale={[0.22, 0.1, 0.14]}
          rotation={[0, -leaf.angle, leaf.tilt]}
          castShadow
        >
          <primitive object={materials.plant} attach="material" />
        </mesh>
      ))}
    </group>
  );
}
