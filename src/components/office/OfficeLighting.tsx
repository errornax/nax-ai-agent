"use client";

import { useEffect, useMemo } from "react";
import * as THREE from "three";
import { RectAreaLightUniformsLib } from "three/examples/jsm/lights/RectAreaLightUniformsLib.js";
import { DEPARTMENTS, DEPARTMENT_BY_ID, OFFICE_BOUNDS } from "@/lib/office/floor-plan";

/**
 * The lighting rig.
 *
 * A premium interior is lit by three things: warm ambient bounce, daylight
 * from the windows, and the ceiling panels themselves. There is no neon and
 * no coloured key light — the only colour comes from the department accents
 * on the ceilings, and even that is very low intensity.
 */
export function OfficeLighting() {
  // The daylight comes from the north side, where the glazing is.
  const sunPosition = useMemo(() => new THREE.Vector3(-8, 26, -30), []);

  // `rectAreaLight` needs the standard lights library, which the renderer
  // does not enable by default. Without this the panels render as black.
  useEffect(() => {
    RectAreaLightUniformsLib.init();
  }, []);

  return (
    <group>
      {/* A warm ambient, which stands in for the bounce light a real room has. */}
      <ambientLight intensity={0.72} color="#f4ece0" />

      {/* The sky/ground fill. Warm above, cooler and darker from the floor. */}
      <hemisphereLight intensity={0.55} color="#fdf6ea" groundColor="#a89e90" />

      {/* The daylight through the windows. */}
      <directionalLight
        position={sunPosition.toArray()}
        intensity={1.55}
        color="#fff8ec"
        castShadow
        shadow-mapSize={[2048, 2048]}
        shadow-camera-left={-30}
        shadow-camera-right={30}
        shadow-camera-top={32}
        shadow-camera-bottom={-32}
        shadow-camera-near={1}
        shadow-camera-far={80}
        shadow-bias={-0.0005}
        shadow-normalBias={0.02}
      />

      {/* A soft fill from the opposite side, so the shadowed faces of the
          furniture are not black. */}
      <directionalLight position={[16, 12, 20]} intensity={0.42} color="#f0ece4" />

      {/* A gentle warm bounce from the middle of the floor. */}
      <pointLight
        position={[0, 4.5, 2]}
        intensity={28}
        distance={44}
        decay={2}
        color="#ffeed6"
      />

      {/* One warm ceiling panel per department, so the light in each room is
          anchored to that room. */}
      {DEPARTMENTS.map((department) => (
        <rectAreaLight
          key={department.id}
          position={[department.x, department.height - 0.3, department.z]}
          rotation={[-Math.PI / 2, 0, 0]}
          width={Math.min(department.width - 2, 8)}
          height={Math.min(department.depth - 1.5, 4)}
          intensity={department.kind === "lounge" ? 2.6 : 2.0}
          color="#fff4e2"
        />
      ))}

      {/* A soft warm light over the lobby and the entrance. */}
      <rectAreaLight
        position={[
          DEPARTMENT_BY_ID.reception.x,
          OFFICE_BOUNDS.wallHeight - 0.4,
          DEPARTMENT_BY_ID.reception.z,
        ]}
        rotation={[-Math.PI / 2, 0, 0]}
        width={6}
        height={2.4}
        intensity={2.2}
        color="#fff2df"
      />
    </group>
  );
}
