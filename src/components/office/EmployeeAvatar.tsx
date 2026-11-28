"use client";

import { useMemo, useRef } from "react";
import { useFrame } from "@react-three/fiber";
import * as THREE from "three";
import {
  parseAvatar,
  buildWidth,
  BODY_PROPORTIONS,
  type AvatarConfig,
} from "@/lib/office/avatar";

export type AnimationState = "idle" | "working" | "walking" | "talking" | "waiting";

interface EmployeeAvatarProps {
  /** The stored avatar JSON. */
  avatar: string | null;
  /** The animation state to play. */
  state: AnimationState;
  /** The employee's name, shown on the name tag. */
  name: string;
  /** The employee's current task, shown on the name tag. */
  currentTask?: string | null;
  /** Whether the employee is selected. */
  selected?: boolean;
  /** The accent colour of the department. */
  accent: string;
  /** Called when the employee is clicked. */
  onSelect?: () => void;
}

/**
 * A digital human employee.
 *
 * The figure is assembled from anatomically proportioned parts — head, neck,
 * torso, hips, arms and legs — with the suit, shirt, tie and hair from the
 * employee's own avatar record. It is never a cube, and never a profile
 * icon: it is a person you can walk around and look at.
 *
 * The animation states are driven by the employee's real agent status, so
 * what you see in the office reflects what the agent is actually doing.
 */
export function EmployeeAvatar({
  avatar,
  state,
  name,
  currentTask,
  selected = false,
  accent,
  onSelect,
}: EmployeeAvatarProps) {
  const config: AvatarConfig = useMemo(() => parseAvatar(avatar), [avatar]);

  const group = useRef<THREE.Group>(null);
  const head = useRef<THREE.Group>(null);
  const leftArm = useRef<THREE.Group>(null);
  const rightArm = useRef<THREE.Group>(null);
  const leftLeg = useRef<THREE.Group>(null);
  const rightLeg = useRef<THREE.Group>(null);
  const torso = useRef<THREE.Group>(null);

  const clock = useRef(0);

  useFrame((_, delta) => {
    clock.current += delta;

    const t = clock.current;

    if (group.current) {
      // A gentle breathing motion keeps the figure from looking frozen.
      group.current.position.y = Math.sin(t * 1.4) * 0.008;
    }

    if (head.current) {
      // While working, the employee looks down at the desk.
      const targetPitch = state === "working" ? -0.34 : state === "talking" ? 0 : -0.05;
      head.current.rotation.x += (targetPitch - head.current.rotation.x) * 0.08;

      // While talking, the head turns slightly towards the listener.
      const targetYaw = state === "talking" ? Math.sin(t * 1.1) * 0.22 : 0;
      head.current.rotation.y += (targetYaw - head.current.rotation.y) * 0.08;

      // A small nod while talking.
      if (state === "talking") {
        head.current.rotation.z = Math.sin(t * 6) * 0.02;
      }
    }

    if (leftArm.current && rightArm.current) {
      if (state === "working") {
        // Both arms reach forward onto the keyboard.
        leftArm.current.rotation.x += (-1.05 - leftArm.current.rotation.x) * 0.1;
        rightArm.current.rotation.x += (-1.05 - rightArm.current.rotation.x) * 0.1;
        leftArm.current.rotation.z = 0.16;
        rightArm.current.rotation.z = -0.16;
        // Typing motion at the hands.
        leftArm.current.position.y = Math.sin(t * 8) * 0.006;
        rightArm.current.position.y = Math.sin(t * 8 + 1.2) * 0.006;
      } else if (state === "talking") {
        // One hand gestures as the employee speaks.
        const gesture = Math.sin(t * 3.2) * 0.42 - 0.5;
        rightArm.current.rotation.x += (gesture - rightArm.current.rotation.x) * 0.12;
        rightArm.current.rotation.z = -0.42;
        leftArm.current.rotation.x += (0.1 - leftArm.current.rotation.x) * 0.12;
        leftArm.current.rotation.z = 0.18;
      } else if (state === "waiting") {
        // Arms folded loosely.
        leftArm.current.rotation.x += (0.55 - leftArm.current.rotation.x) * 0.1;
        rightArm.current.rotation.x += (0.55 - rightArm.current.rotation.x) * 0.1;
        leftArm.current.rotation.z = 0.55;
        rightArm.current.rotation.z = -0.55;
      } else {
        // Idle: arms rest at the sides with a slight sway.
        const sway = Math.sin(t * 1.2) * 0.04;
        leftArm.current.rotation.x += (sway - leftArm.current.rotation.x) * 0.08;
        rightArm.current.rotation.x += (-sway - rightArm.current.rotation.x) * 0.08;
        leftArm.current.rotation.z += (0.1 - leftArm.current.rotation.z) * 0.08;
        rightArm.current.rotation.z += (-0.1 - rightArm.current.rotation.z) * 0.08;
      }
    }

    if (leftLeg.current && rightLeg.current) {
      if (state === "walking") {
        const stride = Math.sin(t * 6) * 0.55;
        leftLeg.current.rotation.x = stride;
        rightLeg.current.rotation.x = -stride;
      } else {
        leftLeg.current.rotation.x += (0 - leftLeg.current.rotation.x) * 0.1;
        rightLeg.current.rotation.x += (0 - rightLeg.current.rotation.x) * 0.1;
      }
    }

    if (torso.current) {
      // Working people lean slightly forward over their desk.
      const targetLean = state === "working" ? 0.12 : 0;
      torso.current.rotation.x += (targetLean - torso.current.rotation.x) * 0.08;
    }
  });

  const h = config.height;
  const w = buildWidth(config.build);

  const headHeight = h * BODY_PROPORTIONS.head;
  const headWidth = headHeight * 0.76;
  const neckHeight = h * BODY_PROPORTIONS.neck;
  const torsoHeight = h * BODY_PROPORTIONS.torso;
  const hipHeight = h * BODY_PROPORTIONS.hips;
  const upperLeg = h * BODY_PROPORTIONS.upperLeg;
  const lowerLeg = h * BODY_PROPORTIONS.lowerLeg;
  const upperArm = h * BODY_PROPORTIONS.upperArm;
  const lowerArm = h * BODY_PROPORTIONS.lowerArm;

  const shoulderY = h - headHeight - neckHeight - torsoHeight;
  const hipTop = shoulderY - torsoHeight;
  const kneeY = hipTop - hipHeight - upperLeg;
  const footY = kneeY - lowerLeg;

  const shoulderWidth = h * 0.235 * w;
  const hipWidth = h * 0.165 * w;

  return (
    <group
      ref={group}
      onClick={(event) => {
        event.stopPropagation();
        onSelect?.();
      }}
      onPointerOver={(event) => {
        event.stopPropagation();
        document.body.style.cursor = "pointer";
      }}
      onPointerOut={() => {
        document.body.style.cursor = "auto";
      }}
    >
      {/* A soft shadow disc under the feet, so the figure is grounded. */}
      <mesh position={[0, 0.02, 0]} rotation={[-Math.PI / 2, 0, 0]}>
        <circleGeometry args={[h * 0.16, 20]} />
        <meshBasicMaterial color="#000000" transparent opacity={0.28} />
      </mesh>

      {/* A selection ring. */}
      {selected && (
        <mesh position={[0, 0.03, 0]} rotation={[-Math.PI / 2, 0, 0]}>
          <ringGeometry args={[h * 0.19, h * 0.22, 40]} />
          <meshBasicMaterial color={accent} transparent opacity={0.9} />
        </mesh>
      )}

      {/* Legs */}
      {[
        { ref: leftLeg, side: -1 },
        { ref: rightLeg, side: 1 },
      ].map(({ ref, side }) => (
        <group
          key={side}
          ref={ref}
          position={[side * hipWidth * 0.5, hipTop - hipHeight, 0]}
        >
          {/* Upper leg */}
          <mesh position={[0, -upperLeg / 2, 0]} castShadow>
            <capsuleGeometry args={[h * 0.052 * w, upperLeg - h * 0.104 * w, 4, 10]} />
            <meshStandardMaterial color={config.suit} roughness={0.85} />
          </mesh>
          {/* Lower leg */}
          <mesh position={[0, -upperLeg - lowerLeg / 2, 0]} castShadow>
            <capsuleGeometry args={[h * 0.042 * w, lowerLeg - h * 0.084 * w, 4, 10]} />
            <meshStandardMaterial color={config.suit} roughness={0.85} />
          </mesh>
          {/* Shoe */}
          <mesh position={[0, -upperLeg - lowerLeg + h * 0.012, h * 0.022]} castShadow>
            <boxGeometry args={[h * 0.075, h * 0.045, h * 0.16]} />
            <meshStandardMaterial color="#1a1d24" roughness={0.6} />
          </mesh>
        </group>
      ))}

      {/* Hips */}
      <mesh position={[0, hipTop - hipHeight / 2, 0]} castShadow>
        <capsuleGeometry args={[hipWidth * 0.6, hipHeight, 4, 12]} />
        <meshStandardMaterial color={config.suit} roughness={0.85} />
      </mesh>

      {/* Torso */}
      <group ref={torso} position={[0, shoulderY, 0]}>
        {/* Jacket */}
        <mesh position={[0, torsoHeight / 2, 0]} castShadow receiveShadow>
          <capsuleGeometry args={[shoulderWidth * 0.52, torsoHeight - shoulderWidth * 0.5, 6, 14]} />
          <meshStandardMaterial color={config.suit} roughness={0.72} metalness={0.02} />
        </mesh>

        {/* Shirt panel down the front */}
        <mesh position={[0, torsoHeight / 2, shoulderWidth * 0.36]}>
          <boxGeometry args={[shoulderWidth * 0.36, torsoHeight * 0.86, h * 0.012]} />
          <meshStandardMaterial color={config.shirt} roughness={0.9} />
        </mesh>

        {/* Collar */}
        <mesh position={[0, torsoHeight * 0.94, shoulderWidth * 0.3]} rotation={[0.2, 0, 0]}>
          <boxGeometry args={[shoulderWidth * 0.44, h * 0.022, h * 0.03]} />
          <meshStandardMaterial color={config.shirt} roughness={0.9} />
        </mesh>

        {/* Tie */}
        <mesh position={[0, torsoHeight * 0.52, shoulderWidth * 0.385]}>
          <boxGeometry args={[h * 0.035, torsoHeight * 0.62, h * 0.008]} />
          <meshStandardMaterial color={config.tie} roughness={0.6} />
        </mesh>

        {/* Arms */}
        {[
          { ref: leftArm, side: -1 },
          { ref: rightArm, side: 1 },
        ].map(({ ref, side }) => (
          <group
            key={side}
            ref={ref}
            position={[side * shoulderWidth * 0.5, torsoHeight * 0.88, 0]}
          >
            {/* Upper arm */}
            <mesh position={[0, -upperArm / 2, 0]} castShadow>
              <capsuleGeometry args={[h * 0.038 * w, upperArm - h * 0.076 * w, 4, 10]} />
              <meshStandardMaterial color={config.suit} roughness={0.72} />
            </mesh>
            {/* Forearm */}
            <mesh position={[0, -upperArm - lowerArm / 2, 0]} castShadow>
              <capsuleGeometry args={[h * 0.03 * w, lowerArm - h * 0.06 * w, 4, 10]} />
              <meshStandardMaterial color={config.suit} roughness={0.72} />
            </mesh>
            {/* Cuff */}
            <mesh position={[0, -upperArm - lowerArm + h * 0.006, 0]}>
              <cylinderGeometry args={[h * 0.031 * w, h * 0.031 * w, h * 0.016, 12]} />
              <meshStandardMaterial color={config.shirt} roughness={0.9} />
            </mesh>
            {/* Hand */}
            <mesh position={[0, -upperArm - lowerArm - h * 0.018, 0]} castShadow>
              <sphereGeometry args={[h * 0.031 * w, 12, 10]} />
              <meshStandardMaterial color={config.skin} roughness={0.85} />
            </mesh>
          </group>
        ))}
      </group>

      {/* Neck */}
      <mesh position={[0, shoulderY + torsoHeight + neckHeight / 2, 0]}>
        <cylinderGeometry args={[h * 0.026, h * 0.03, neckHeight, 12]} />
        <meshStandardMaterial color={config.skin} roughness={0.9} />
      </mesh>

      {/* Head */}
      <group
        ref={head}
        position={[0, shoulderY + torsoHeight + neckHeight + headHeight / 2, 0]}
      >
        {/* Skull */}
        <mesh castShadow>
          <sphereGeometry args={[headWidth / 2, 20, 18]} />
          <meshStandardMaterial color={config.skin} roughness={0.78} />
        </mesh>

        {/* Jaw, so the head is not a perfect sphere. */}
        <mesh position={[0, -headHeight * 0.24, headWidth * 0.06]} castShadow>
          <sphereGeometry args={[headWidth * 0.34, 16, 12]} />
          <meshStandardMaterial color={config.skin} roughness={0.78} />
        </mesh>

        {/* Ears */}
        {[-1, 1].map((side) => (
          <mesh key={side} position={[side * headWidth * 0.47, -headHeight * 0.02, 0]}>
            <sphereGeometry args={[headWidth * 0.1, 8, 8]} />
            <meshStandardMaterial color={config.skin} roughness={0.85} />
          </mesh>
        ))}

        {/* Nose */}
        <mesh position={[0, -headHeight * 0.02, headWidth * 0.47]}>
          <coneGeometry args={[headWidth * 0.07, headHeight * 0.12, 8]} />
          <meshStandardMaterial color={config.skin} roughness={0.8} />
        </mesh>

        {/* Eyes */}
        {[-1, 1].map((side) => (
          <group key={side} position={[side * headWidth * 0.17, headHeight * 0.08, headWidth * 0.42]}>
            <mesh>
              <sphereGeometry args={[headWidth * 0.055, 10, 10]} />
              <meshStandardMaterial color="#f8fafc" roughness={0.4} />
            </mesh>
            <mesh position={[0, 0, headWidth * 0.035]}>
              <sphereGeometry args={[headWidth * 0.028, 10, 10]} />
              <meshStandardMaterial color="#1c1c1c" roughness={0.3} />
            </mesh>
          </group>
        ))}

        {/* Brows */}
        {[-1, 1].map((side) => (
          <mesh
            key={side}
            position={[side * headWidth * 0.17, headHeight * 0.17, headWidth * 0.42]}
            rotation={[0, 0, side * 0.12]}
          >
            <boxGeometry args={[headWidth * 0.16, headWidth * 0.03, headWidth * 0.03]} />
            <meshStandardMaterial color={config.hair} roughness={0.9} />
          </mesh>
        ))}

        {/* Mouth */}
        <mesh position={[0, -headHeight * 0.16, headWidth * 0.42]}>
          <boxGeometry args={[headWidth * 0.2, headWidth * 0.028, headWidth * 0.02]} />
          <meshStandardMaterial color="#8a4b4b" roughness={0.7} />
        </mesh>

        {/* Hair */}
        <Hair config={config} headWidth={headWidth} headHeight={headHeight} />

        {/* Beard */}
        {config.beard && (
          <mesh position={[0, -headHeight * 0.2, headWidth * 0.32]}>
            <sphereGeometry args={[headWidth * 0.3, 14, 12]} />
            <meshStandardMaterial color={config.hair} roughness={0.95} />
          </mesh>
        )}

        {/* Glasses */}
        {config.glasses && (
          <group position={[0, headHeight * 0.08, headWidth * 0.45]}>
            {[-1, 1].map((side) => (
              <mesh key={side} position={[side * headWidth * 0.17, 0, 0]}>
                <torusGeometry args={[headWidth * 0.11, headWidth * 0.014, 8, 16]} />
                <meshStandardMaterial color="#1f2430" roughness={0.4} metalness={0.5} />
              </mesh>
            ))}
            <mesh position={[0, 0, -headWidth * 0.17]}>
              <boxGeometry args={[headWidth * 0.16, headWidth * 0.012, headWidth * 0.012]} />
              <meshStandardMaterial color="#1f2430" roughness={0.4} metalness={0.5} />
            </mesh>
          </group>
        )}

        {/* A name tag above the head. */}
        <group position={[0, headHeight * 0.72, 0]}>
          <mesh>
            <planeGeometry args={[headWidth * 1.5, headHeight * 0.42]} />
            <meshBasicMaterial
              color="#0b0e14"
              transparent
              opacity={0.82}
              side={THREE.DoubleSide}
              depthWrite={false}
            />
          </mesh>
        </group>
      </group>

      {/* The status halo, which shows the employee's real agent status. */}
      <mesh position={[0, h + 0.12, 0]} rotation={[-Math.PI / 2, 0, 0]}>
        <ringGeometry args={[h * 0.045, h * 0.065, 20]} />
        <meshBasicMaterial color={accent} transparent opacity={0.85} />
      </mesh>
    </group>
  );
}

/**
 * The employee's hair, shaped by their hair style.
 */
function Hair({
  config,
  headWidth,
  headHeight,
}: {
  config: AvatarConfig;
  headWidth: number;
  headHeight: number;
}) {
  const material = (
    <meshStandardMaterial color={config.hair} roughness={0.95} metalness={0} />
  );

  switch (config.hairStyle) {
    case "long":
      return (
        <group>
          <mesh position={[0, headHeight * 0.06, -headWidth * 0.06]} castShadow>
            <sphereGeometry args={[headWidth * 0.54, 18, 16, 0, Math.PI * 2, 0, Math.PI * 0.62]} />
            {material}
          </mesh>
          <mesh position={[0, -headHeight * 0.34, -headWidth * 0.16]} castShadow>
            <capsuleGeometry args={[headWidth * 0.4, headHeight * 0.7, 4, 12]} />
            {material}
          </mesh>
        </group>
      );

    case "bob":
      return (
        <group>
          <mesh position={[0, headHeight * 0.05, -headWidth * 0.04]} castShadow>
            <sphereGeometry args={[headWidth * 0.54, 18, 16, 0, Math.PI * 2, 0, Math.PI * 0.66]} />
            {material}
          </mesh>
          <mesh position={[0, -headHeight * 0.2, -headWidth * 0.1]} castShadow>
            <sphereGeometry args={[headWidth * 0.5, 16, 14]} />
            {material}
          </mesh>
        </group>
      );

    case "ponytail":
      return (
        <group>
          <mesh position={[0, headHeight * 0.07, -headWidth * 0.04]} castShadow>
            <sphereGeometry args={[headWidth * 0.52, 18, 16, 0, Math.PI * 2, 0, Math.PI * 0.6]} />
            {material}
          </mesh>
          <mesh
            position={[0, -headHeight * 0.05, -headWidth * 0.52]}
            rotation={[0.5, 0, 0]}
            castShadow
          >
            <capsuleGeometry args={[headWidth * 0.12, headHeight * 0.7, 4, 10]} />
            {material}
          </mesh>
        </group>
      );

    case "bun":
      return (
        <group>
          <mesh position={[0, headHeight * 0.07, -headWidth * 0.04]} castShadow>
            <sphereGeometry args={[headWidth * 0.52, 18, 16, 0, Math.PI * 2, 0, Math.PI * 0.6]} />
            {material}
          </mesh>
          <mesh position={[0, headHeight * 0.34, -headWidth * 0.38]} castShadow>
            <sphereGeometry args={[headWidth * 0.2, 12, 12]} />
            {material}
          </mesh>
        </group>
      );

    case "receding":
      return (
        <group>
          <mesh position={[0, headHeight * 0.02, -headWidth * 0.12]} castShadow>
            <sphereGeometry args={[headWidth * 0.5, 18, 16, 0, Math.PI * 2, 0, Math.PI * 0.42]} />
            {material}
          </mesh>
          {[-1, 1].map((side) => (
            <mesh key={side} position={[side * headWidth * 0.46, headHeight * 0.02, 0]}>
              <sphereGeometry args={[headWidth * 0.13, 10, 10]} />
              {material}
            </mesh>
          ))}
        </group>
      );

    case "curly":
      return (
        <group>
          <mesh position={[0, headHeight * 0.05, 0]} castShadow>
            <sphereGeometry args={[headWidth * 0.53, 18, 16]} />
            {material}
          </mesh>
          {[
            [0.22, 0.28, 0.2],
            [-0.22, 0.28, 0.2],
            [0, 0.3, -0.3],
            [0.3, 0.1, -0.1],
            [-0.3, 0.1, -0.1],
            [0, 0.34, 0.24],
          ].map(([dx, dy, dz], index) => (
            <mesh
              key={index}
              position={[dx * headWidth, dy * headHeight, dz * headWidth]}
              castShadow
            >
              <sphereGeometry args={[headWidth * 0.17, 10, 10]} />
              {material}
            </mesh>
          ))}
        </group>
      );

    case "short":
    default:
      return (
        <mesh position={[0, headHeight * 0.05, -headWidth * 0.02]} castShadow>
          <sphereGeometry args={[headWidth * 0.52, 18, 16, 0, Math.PI * 2, 0, Math.PI * 0.55]} />
          {material}
        </mesh>
      );
  }
}
