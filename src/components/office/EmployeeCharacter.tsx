"use client";

import { useMemo, useRef } from "react";
import { useFrame } from "@react-three/fiber";
import * as THREE from "three";
import { CLOTHING } from "@/lib/office/palette";
import { BODY_PROPORTIONS, buildWidth } from "@/lib/office/avatar";
import type { OfficeAppearance } from "@/lib/office/appearance";

/**
 * The animation states an employee can be in.
 *
 * `meeting` and `on_break` are the two that move the figure: the employee
 * stands rather than sits, and the arms change to a presenting or a
 * holding-a-cup pose.
 */
export type AnimationState =
  | "idle"
  | "working"
  | "typing"
  | "reading"
  | "reviewing"
  | "presenting"
  | "discussing"
  | "meeting"
  | "walking"
  | "on_break"
  | "waiting";

interface EmployeeCharacterProps {
  /** The employee's derived appearance. */
  appearance: OfficeAppearance;
  /** The animation state to play. */
  state: AnimationState;
  /** The employee's name, shown when the name tag is shown. */
  name?: string;
  /** Whether the employee is selected. */
  selected?: boolean;
  /** The accent colour of the department. */
  accent: string;
  /** Called when the employee is clicked. */
  onSelect?: () => void;
}

/**
 * A Saudi professional employee.
 *
 * The figure is assembled from anatomically proportioned parts and dressed
 * in ordinary contemporary Saudi professional clothing:
 *
 *   - Men wear a thobe — a long, loose robe — with a shemagh or a ghutra
 *     held by an agal.
 *   - Women wear a contemporary abaya over an inner garment, with the head
 *     uncovered and the hair worn naturally.
 *
 * The proportions are deliberately ordinary. There is no armour, no glow and
 * no stylisation: this is a person at a desk on an ordinary working day.
 */
export function EmployeeCharacter({
  appearance,
  state,
  name,
  selected = false,
  accent,
  onSelect,
}: EmployeeCharacterProps) {
  const group = useRef<THREE.Group>(null);
  const head = useRef<THREE.Group>(null);
  const leftArm = useRef<THREE.Group>(null);
  const rightArm = useRef<THREE.Group>(null);
  const leftLeg = useRef<THREE.Group>(null);
  const rightLeg = useRef<THREE.Group>(null);
  const torso = useRef<THREE.Group>(null);

  const clock = useRef(0);

  const h = appearance.height;
  const w = buildWidth(appearance.build);

  const headHeight = h * BODY_PROPORTIONS.head;
  const headWidth = headHeight * 0.74;
  const neckHeight = h * BODY_PROPORTIONS.neck;
  const torsoHeight = h * BODY_PROPORTIONS.torso;
  const hipHeight = h * BODY_PROPORTIONS.hips;
  const upperLeg = h * BODY_PROPORTIONS.upperLeg;
  const lowerLeg = h * BODY_PROPORTIONS.lowerLeg;
  const upperArm = h * BODY_PROPORTIONS.upperArm;
  const lowerArm = h * BODY_PROPORTIONS.lowerArm;

  // The torso is modelled hanging down from the shoulder line, so the
  // shoulder line is the top of the torso and `torsoY` is its bottom —
  // which is where the hips begin.
  const shoulderLine = h - headHeight - neckHeight;
  const shoulderY = shoulderLine - torsoHeight;
  const hipTop = shoulderY;
  const kneeY = hipTop - hipHeight - upperLeg;
  const footY = kneeY - lowerLeg;

  const shoulderWidth = h * 0.225 * w;
  const hipWidth = h * 0.16 * w;

  // A thobe falls to the ankle. An abaya falls to just above the ankle, so
  // both reveal a little of the shoe.
  const garmentBottom = appearance.garment === "thobe" ? footY + h * 0.045 : footY + h * 0.11;

  const isFemale = appearance.garment === "abaya";

  // The abaya is a loose, straight garment. The thobe is narrower at the
  // shoulder and falls in a straight column.
  // The garment is one piece: it is worn over the shoulders and falls all
  // the way to the hem. Modelling the chest separately from the skirt made
  // the figure read as two stacked cylinders, so the body below is covered
  // by the garment itself.
  const garmentWidth = isFemale ? shoulderWidth * 0.52 : shoulderWidth * 0.42;

  // The garment starts at the shoulder line and ends at the hem.
  const garmentTop = shoulderLine - h * 0.012;
  const garmentLength = garmentTop - garmentBottom;

  const garmentMaterial = useMemo(
    () =>
      new THREE.MeshStandardMaterial({
        color: appearance.garmentColour,
        roughness: 0.94,
        metalness: 0,
      }),
    [appearance.garmentColour],
  );

  const trimMaterial = useMemo(
    () =>
      new THREE.MeshStandardMaterial({
        color: appearance.trimColour,
        roughness: 0.92,
        metalness: 0,
      }),
    [appearance.trimColour],
  );

  const skinMaterial = useMemo(
    () =>
      new THREE.MeshStandardMaterial({
        color: appearance.skin,
        roughness: 0.78,
        metalness: 0,
      }),
    [appearance.skin],
  );

  const hairMaterial = useMemo(
    () =>
      new THREE.MeshStandardMaterial({
        color: appearance.hair,
        roughness: 0.95,
        metalness: 0,
      }),
    [appearance.hair],
  );

  useFrame((_, delta) => {
    clock.current += delta;
    const t = clock.current;

    if (group.current) {
      // Natural idle breathing; walking uses a subtle, stride-synchronised rise.
      const breathing = Math.sin(t * 1.25) * 0.012;
      const walkingBob = state === "walking" ? Math.abs(Math.sin(t * 5.5)) * 0.018 : 0;
      group.current.position.y = breathing + walkingBob;
    }

    if (head.current) {
      // Working people look down at their desk. Reading and reviewing dip
      // the head a little further.
      let targetPitch = -0.05;
      if (state === "typing" || state === "working") targetPitch = -0.3;
      else if (state === "reading") targetPitch = -0.38;
      else if (state === "reviewing") targetPitch = -0.22;
      else if (state === "presenting") targetPitch = 0.04;
      else if (state === "meeting" || state === "discussing") targetPitch = -0.02;

      head.current.rotation.x += (targetPitch - head.current.rotation.x) * 0.08;

      // In a discussion the head turns toward the person speaking.
      const targetYaw =
        state === "discussing" ? Math.sin(t * 0.9) * 0.24 :
        state === "meeting" ? Math.sin(t * 0.5) * 0.12 :
        state === "idle" ? Math.sin(t * 0.32) * 0.075 : 0;

      head.current.rotation.y += (targetYaw - head.current.rotation.y) * 0.08;
      head.current.rotation.z = 0;
    }

    if (leftArm.current && rightArm.current) {
      if (state === "walking") {
        // Reuse the existing body rig for a restrained, coordinated gait.
        const swing = Math.sin(t * 5.5) * 0.34;
        // Arms counter-swing against the opposite leg, as in a natural gait.
        leftArm.current.rotation.x += (-swing - leftArm.current.rotation.x) * 0.22;
        rightArm.current.rotation.x += (swing - rightArm.current.rotation.x) * 0.22;
        leftArm.current.rotation.z += (0.12 - leftArm.current.rotation.z) * 0.12;
        rightArm.current.rotation.z += (-0.12 - rightArm.current.rotation.z) * 0.12;
      } else if (state === "typing" || state === "working") {
        // Both forearms rest on the desk, with a light typing motion.
        leftArm.current.rotation.x += (-1.15 - leftArm.current.rotation.x) * 0.1;
        rightArm.current.rotation.x += (-1.15 - rightArm.current.rotation.x) * 0.1;
        leftArm.current.rotation.z = 0.18;
        rightArm.current.rotation.z = -0.18;
        leftArm.current.position.y = Math.sin(t * 7.5) * 0.005;
        rightArm.current.position.y = Math.sin(t * 7.5 + 1.1) * 0.005;
      } else if (state === "reading") {
        // The hands come together in front, holding a document.
        leftArm.current.rotation.x += (-1.0 - leftArm.current.rotation.x) * 0.1;
        rightArm.current.rotation.x += (-1.0 - rightArm.current.rotation.x) * 0.1;
        leftArm.current.rotation.z = 0.42;
        rightArm.current.rotation.z = -0.42;
        leftArm.current.position.y = 0;
        rightArm.current.position.y = 0;
      } else if (state === "reviewing") {
        // One hand rests on the desk, the other holds a page.
        leftArm.current.rotation.x += (-0.75 - leftArm.current.rotation.x) * 0.1;
        rightArm.current.rotation.x += (-1.25 - rightArm.current.rotation.x) * 0.1;
        leftArm.current.rotation.z = 0.3;
        rightArm.current.rotation.z = -0.5;
        leftArm.current.position.y = 0;
        rightArm.current.position.y = 0;
      } else if (state === "presenting") {
        // One arm lifts, open, toward the audience.
        const gesture = -0.75 + Math.sin(t * 1.6) * 0.12;
        rightArm.current.rotation.x += (gesture - rightArm.current.rotation.x) * 0.12;
        rightArm.current.rotation.z = -0.62;
        leftArm.current.rotation.x += (0.2 - leftArm.current.rotation.x) * 0.12;
        leftArm.current.rotation.z = 0.24;
      } else if (state === "discussing") {
        // A conversational gesture with one hand.
        const gesture = Math.sin(t * 2.4) * 0.3 - 0.55;
        rightArm.current.rotation.x += (gesture - rightArm.current.rotation.x) * 0.12;
        rightArm.current.rotation.z = -0.34;
        leftArm.current.rotation.x += (0.3 - leftArm.current.rotation.x) * 0.12;
        leftArm.current.rotation.z = 0.2;
      } else if (state === "meeting") {
        // Hands folded calmly on the table.
        leftArm.current.rotation.x += (-0.85 - leftArm.current.rotation.x) * 0.1;
        rightArm.current.rotation.x += (-0.85 - rightArm.current.rotation.x) * 0.1;
        leftArm.current.rotation.z = 0.34;
        rightArm.current.rotation.z = -0.34;
      } else if (state === "on_break") {
        // Holding a cup.
        rightArm.current.rotation.x += (-1.5 - rightArm.current.rotation.x) * 0.1;
        rightArm.current.rotation.z = -0.28;
        leftArm.current.rotation.x += (0.05 - leftArm.current.rotation.x) * 0.1;
        leftArm.current.rotation.z = 0.16;
      } else if (state === "waiting") {
        // Arms folded loosely.
        leftArm.current.rotation.x += (0.6 - leftArm.current.rotation.x) * 0.1;
        rightArm.current.rotation.x += (0.6 - rightArm.current.rotation.x) * 0.1;
        leftArm.current.rotation.z = 0.5;
        rightArm.current.rotation.z = -0.5;
      } else {
        // Idle: arms rest at the sides with a slight sway.
        const sway = Math.sin(t * 0.85) * 0.045;
        leftArm.current.rotation.x += (sway - leftArm.current.rotation.x) * 0.08;
        rightArm.current.rotation.x += (-sway - rightArm.current.rotation.x) * 0.08;
        leftArm.current.rotation.z += (0.09 - leftArm.current.rotation.z) * 0.08;
        rightArm.current.rotation.z += (-0.09 - rightArm.current.rotation.z) * 0.08;
      }
    }

    if (leftLeg.current && rightLeg.current) {
      if (state === "walking") {
        const stride = Math.sin(t * 5.5) * 0.48;
        leftLeg.current.rotation.x = stride;
        rightLeg.current.rotation.x = -stride;
      } else {
        const idleShift = state === "idle" ? Math.sin(t * 0.8) * 0.018 : 0;
        leftLeg.current.rotation.x += (idleShift - leftLeg.current.rotation.x) * 0.08;
        rightLeg.current.rotation.x += (-idleShift - rightLeg.current.rotation.x) * 0.08;
      }
    }

    if (torso.current) {
      // Working people lean slightly forward over their desk.
      let targetLean = 0;
      if (state === "typing" || state === "working") targetLean = 0.11;
      else if (state === "reading") targetLean = 0.16;
      else if (state === "reviewing") targetLean = 0.08;
      else if (state === "presenting") targetLean = -0.04;

      if (state === "idle") targetLean = Math.sin(t * 0.55) * 0.012;
      else if (state === "walking") targetLean = 0.035;

      torso.current.rotation.x += (targetLean - torso.current.rotation.x) * 0.08;
    }
  });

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
      <mesh position={[0, 0.015, 0]} rotation={[-Math.PI / 2, 0, 0]}>
        <circleGeometry args={[h * 0.19, 24]} />
        <meshBasicMaterial color="#5a4f42" transparent opacity={0.22} />
      </mesh>

      {/* A selection ring on the floor. */}
      {selected && (
        <mesh position={[0, 0.025, 0]} rotation={[-Math.PI / 2, 0, 0]}>
          <ringGeometry args={[h * 0.21, h * 0.245, 44]} />
          <meshBasicMaterial color={accent} transparent opacity={0.95} />
        </mesh>
      )}

      {/* ---- Legs and shoes ---- */}
      {[
        { ref: leftLeg, side: -1 },
        { ref: rightLeg, side: 1 },
      ].map(({ ref, side }) => (
        <group
          key={side}
          ref={ref}
          position={[side * hipWidth * 0.42, hipTop - hipHeight, 0]}
        >
          <mesh position={[0, -upperLeg / 2, 0]} castShadow>
            <capsuleGeometry args={[h * 0.049 * w, upperLeg - h * 0.098 * w, 4, 10]} />
            <meshStandardMaterial color={appearance.garmentColour} roughness={0.94} />
          </mesh>
          <mesh position={[0, -upperLeg - lowerLeg / 2, 0]} castShadow>
            <capsuleGeometry args={[h * 0.041 * w, lowerLeg - h * 0.082 * w, 4, 10]} />
            <meshStandardMaterial color={appearance.garmentColour} roughness={0.94} />
          </mesh>
          {/* A sandal-style shoe. */}
          <mesh position={[0, -upperLeg - lowerLeg + h * 0.014, h * 0.026]} castShadow>
            <boxGeometry args={[h * 0.072, h * 0.05, h * 0.165]} />
            <meshStandardMaterial color={CLOTHING.leather} roughness={0.62} />
          </mesh>
        </group>
      ))}

      {/* ---- The garment ---- */}
      {/*
        A thobe and an abaya are both a single loose column of cloth. The
        thobe has a short collar and a chest opening; the abaya is a wide,
        open-fronted robe with an inner garment visible beneath.
      */}
      <mesh
        position={[0, garmentBottom + garmentLength / 2, 0]}
        castShadow
        receiveShadow
      >
        <cylinderGeometry
          args={[
            shoulderWidth * 0.42,
            garmentWidth,
            Math.max(0.2, garmentLength - garmentWidth * 0.5),
            24,
          ]}
        />
        <primitive object={garmentMaterial} attach="material" />
      </mesh>

      {/* The rounded hem of the garment. */}
      <mesh position={[0, garmentBottom + garmentWidth * 0.3, 0]} scale={[1, 0.3, 1]}>
        <sphereGeometry args={[garmentWidth, 18, 12]} />
        <primitive object={garmentMaterial} attach="material" />
      </mesh>

      {/* The shoulders of the garment, which sit above the falling column. */}
      <group ref={torso} position={[0, shoulderY, 0]}>
        {/* The upper body, which sits inside the garment and gives it
            shoulders to hang from. */}
        <mesh position={[0, torsoHeight * 0.5, 0]} castShadow receiveShadow>
          <cylinderGeometry
            args={[
              shoulderWidth * 0.36,
              shoulderWidth * 0.3,
              torsoHeight,
              16,
            ]}
          />
          <primitive object={garmentMaterial} attach="material" />
        </mesh>

        {isFemale ? (
          <>
            {/* An open abaya shows the inner garment down the front. */}
            <mesh position={[0, torsoHeight * 0.48, shoulderWidth * 0.29]}>
              <boxGeometry args={[shoulderWidth * 0.34, torsoHeight * 0.94, h * 0.01]} />
              <meshStandardMaterial color={appearance.innerGarment} roughness={0.92} />
            </mesh>
            {/* The front edges of the open abaya, lying against the robe. */}
            {[-1, 1].map((side) => (
              <mesh
                key={side}
                position={[side * shoulderWidth * 0.13, torsoHeight * 0.5, shoulderWidth * 0.42]}
                castShadow
              >
                <boxGeometry args={[shoulderWidth * 0.11, torsoHeight * 0.96, h * 0.008]} />
                <primitive object={garmentMaterial} attach="material" />
              </mesh>
            ))}
          </>
        ) : (
          <>
            {/* The thobe's collar, at the neck. */}
            <mesh position={[0, torsoHeight * 1.02, shoulderWidth * 0.13]} rotation={[0.2, 0, 0]}>
              <boxGeometry args={[shoulderWidth * 0.3, h * 0.026, h * 0.03]} />
              <primitive object={trimMaterial} attach="material" />
            </mesh>
            {/* The placket down the chest. */}
            <mesh position={[0, torsoHeight * 0.5, shoulderWidth * 0.31]}>
              <boxGeometry args={[h * 0.018, torsoHeight * 0.78, h * 0.008]} />
              <primitive object={trimMaterial} attach="material" />
            </mesh>
            {/* The chest pocket. */}
            <mesh position={[shoulderWidth * 0.16, torsoHeight * 0.62, shoulderWidth * 0.3]}>
              <boxGeometry args={[h * 0.055, h * 0.06, h * 0.006]} />
              <primitive object={trimMaterial} attach="material" />
            </mesh>
          </>
        )}

        {/* ---- Arms ---- */}
        {[
          { ref: leftArm, side: -1 },
          { ref: rightArm, side: 1 },
        ].map(({ ref, side }) => (
          <group
            key={side}
            ref={ref}
            position={[side * shoulderWidth * 0.4, torsoHeight * 0.86, 0]}
            rotation={[0, 0, side * 0.05]}
          >
            {/* The sleeve is the same cloth as the garment. */}
            <mesh position={[0, -upperArm / 2, 0]} castShadow>
              <capsuleGeometry
                args={[
                  isFemale ? h * 0.055 * w : h * 0.031 * w,
                  upperArm - (isFemale ? h * 0.11 : h * 0.062) * w,
                  4,
                  10,
                ]}
              />
              <primitive object={garmentMaterial} attach="material" />
            </mesh>
            <mesh position={[0, -upperArm - lowerArm / 2, 0]} castShadow>
              <capsuleGeometry
                args={[
                  isFemale ? h * 0.05 * w : h * 0.025 * w,
                  lowerArm - (isFemale ? h * 0.1 : h * 0.05) * w,
                  4,
                  10,
                ]}
              />
              <primitive object={garmentMaterial} attach="material" />
            </mesh>
            {/* The cuff. */}
            <mesh position={[0, -upperArm - lowerArm + h * 0.006, 0]}>
              <cylinderGeometry args={[h * 0.03 * w, h * 0.03 * w, h * 0.016, 12]} />
              <primitive object={trimMaterial} attach="material" />
            </mesh>
            {/* The hand. */}
            <mesh position={[0, -upperArm - lowerArm - h * 0.018, 0]} castShadow>
              <sphereGeometry args={[h * 0.03 * w, 12, 10]} />
              <primitive object={skinMaterial} attach="material" />
            </mesh>
          </group>
        ))}
      </group>

      {/* ---- Neck ----
          The neck runs up into the jaw, so there is no gap between the
          head and the shoulders. */}
      <mesh position={[0, shoulderLine + neckHeight * 0.9, 0]}>
        <cylinderGeometry args={[h * 0.022, h * 0.028, neckHeight * 2.1, 12]} />
        <primitive object={skinMaterial} attach="material" />
      </mesh>

      {/* ---- Head ---- */}
      <group
        ref={head}
        position={[0, shoulderLine + neckHeight * 0.85 + headHeight / 2, 0]}
      >
        {/* The skull. */}
        <mesh castShadow>
          <sphereGeometry args={[headWidth / 2, 22, 18]} />
          <primitive object={skinMaterial} attach="material" />
        </mesh>

        {/* The jaw, so the head is not a perfect sphere. */}
        <mesh position={[0, -headHeight * 0.2, headWidth * 0.04]} castShadow>
          <sphereGeometry args={[headWidth * 0.3, 16, 12]} />
          <primitive object={skinMaterial} attach="material" />
        </mesh>

        {/* The ears. */}
        {[-1, 1].map((side) => (
          <mesh key={side} position={[side * headWidth * 0.47, -headHeight * 0.02, 0]}>
            <sphereGeometry args={[headWidth * 0.09, 8, 8]} />
            <primitive object={skinMaterial} attach="material" />
          </mesh>
        ))}

        {/* The nose. */}
        <mesh
          position={[0, -headHeight * 0.02, headWidth * 0.5]}
          rotation={[Math.PI / 2, 0, 0]}
        >
          <coneGeometry args={[headWidth * 0.07, headHeight * 0.14, 10]} />
          <primitive object={skinMaterial} attach="material" />
        </mesh>

        {/* The eyes — ordinary dark eyes, not lit or glowing. */}
        {[-1, 1].map((side) => (
          <group
            key={side}
            position={[side * headWidth * 0.17, headHeight * 0.08, headWidth * 0.5]}
          >
            <mesh>
              <sphereGeometry args={[headWidth * 0.05, 10, 10]} />
              <meshStandardMaterial color="#f4f1ea" roughness={0.42} />
            </mesh>
            <mesh position={[0, 0, headWidth * 0.025]}>
              <sphereGeometry args={[headWidth * 0.026, 10, 10]} />
              <meshStandardMaterial color="#2b2320" roughness={0.28} />
            </mesh>
          </group>
        ))}

        {/* The brows. */}
        {[-1, 1].map((side) => (
          <mesh
            key={side}
            position={[side * headWidth * 0.17, headHeight * 0.16, headWidth * 0.5]}
            rotation={[0, 0, -side * 0.1]}
          >
            <boxGeometry args={[headWidth * 0.15, headWidth * 0.028, headWidth * 0.028]} />
            <primitive object={hairMaterial} attach="material" />
          </mesh>
        ))}

        {/* The mouth. */}
        <mesh position={[0, -headHeight * 0.15, headWidth * 0.52]}>
          <boxGeometry args={[headWidth * 0.17, headWidth * 0.024, headWidth * 0.018]} />
          <meshStandardMaterial color="#9a6a5e" roughness={0.7} />
        </mesh>

        {/* ---- The hair ---- */}
        {appearance.headwear === "none" && (
          <Hair
            style={appearance.hairStyle}
            headWidth={headWidth}
            headHeight={headHeight}
            material={hairMaterial}
          />
        )}

        {/* A short beard, for the men who have one. */}
        {appearance.beard && (
          <mesh position={[0, -headHeight * 0.22, headWidth * 0.34]} scale={[1, 0.9, 0.6]}>
            <sphereGeometry args={[headWidth * 0.29, 14, 12]} />
            <primitive object={hairMaterial} attach="material" />
          </mesh>
        )}

        {/* Ordinary eyeglasses. */}
        {appearance.glasses && (
          <group position={[0, headHeight * 0.08, headWidth * 0.52]}>
            {[-1, 1].map((side) => (
              <mesh key={side} position={[side * headWidth * 0.17, 0, 0]}>
                <torusGeometry args={[headWidth * 0.1, headWidth * 0.012, 8, 16]} />
                <meshStandardMaterial color="#3a3a3c" roughness={0.4} metalness={0.5} />
              </mesh>
            ))}
            <mesh position={[0, 0, headWidth * 0.02]}>
              <boxGeometry args={[headWidth * 0.15, headWidth * 0.01, headWidth * 0.01]} />
              <meshStandardMaterial color="#3a3a3c" roughness={0.4} metalness={0.5} />
            </mesh>
          </group>
        )}

        {/* ---- The head covering ---- */}
        {appearance.headwear === "shemagh" && (
          <Shemagh headWidth={headWidth} headHeight={headHeight} />
        )}
        {appearance.headwear === "ghutra" && (
          <Ghutra headWidth={headWidth} headHeight={headHeight} />
        )}

        {/* The name tag, which only appears when the employee is selected. */}
        {selected && name && (
          <group position={[0, headHeight * 0.78, 0]}>
            <NameTag name={name} width={headWidth * 1.9} height={headHeight * 0.44} />
          </group>
        )}
      </group>
      {/* The status marker above the head, in the department's colour. */}
      <mesh position={[0, h + 0.1, 0]} rotation={[-Math.PI / 2, 0, 0]}>
        <ringGeometry args={[h * 0.04, h * 0.058, 20]} />
        <meshBasicMaterial color={accent} transparent opacity={0.8} />
      </mesh>
    </group>
  );
}

/**
 * A readable name tag.
 *
 * The text is drawn onto a canvas texture rather than loaded from a font
 * service, so the office has no network dependency and no layout shift when
 * the tag appears.
 */
function NameTag({ name, width, height }: { name: string; width: number; height: number }) {
  const texture = useMemo(() => {
    const canvas = document.createElement("canvas");
    canvas.width = 512;
    canvas.height = 128;

    const context = canvas.getContext("2d");
    if (!context) return null;

    // A soft warm card, so the label reads against the office.
    context.fillStyle = "rgba(252, 249, 243, 0.95)";
    context.beginPath();
    context.roundRect(4, 4, canvas.width - 8, canvas.height - 8, 22);
    context.fill();

    context.strokeStyle = "rgba(120, 106, 88, 0.35)";
    context.lineWidth = 3;
    context.stroke();

    context.fillStyle = "#2e2820";
    context.font = "600 46px system-ui, sans-serif";
    context.textAlign = "center";
    context.textBaseline = "middle";
    context.fillText(name, canvas.width / 2, canvas.height / 2, canvas.width - 48);

    const map = new THREE.CanvasTexture(canvas);
    map.needsUpdate = true;
    return map;
  }, [name]);

  if (!texture) return null;

  return (
    <mesh>
      <planeGeometry args={[width, height]} />
      <meshBasicMaterial map={texture} transparent side={THREE.DoubleSide} depthWrite={false} />
    </mesh>
  );
}

/**
 * The men's head covering: a red-and-white shemagh held by a black agal.
 *
 * The cloth drapes over the head and falls to the shoulders on both sides,
 * which is how a shemagh is actually worn.
 */
function Shemagh({ headWidth, headHeight }: { headWidth: number; headHeight: number }) {
  return (
    <group>
      <HeadCloth headWidth={headWidth} headHeight={headHeight} colour={CLOTHING.shemaghRed} />

      {/* The two falling sides, which hang down past the ears. */}
      {[-1, 1].map((side) => (
        <mesh
          key={side}
          position={[side * headWidth * 0.46, -headHeight * 0.14, -headWidth * 0.24]}
          rotation={[0.04, 0, side * 0.05]}
          castShadow
        >
          <capsuleGeometry args={[headWidth * 0.07, headHeight * 0.58, 4, 10]} />
          <meshStandardMaterial color={CLOTHING.shemaghRed} roughness={0.95} />
        </mesh>
      ))}
    </group>
  );
}

/**
 * The men's other head covering: a plain white ghutra held by a black agal.
 */
function Ghutra({ headWidth, headHeight }: { headWidth: number; headHeight: number }) {
  return (
    <group>
      <HeadCloth headWidth={headWidth} headHeight={headHeight} colour={CLOTHING.ghutraWhite} />

      {/* The two falling sides, which hang down past the ears. */}
      {[-1, 1].map((side) => (
        <mesh
          key={side}
          position={[side * headWidth * 0.46, -headHeight * 0.14, -headWidth * 0.24]}
          rotation={[0.04, 0, side * 0.05]}
          castShadow
        >
          <capsuleGeometry args={[headWidth * 0.07, headHeight * 0.58, 4, 10]} />
          <meshStandardMaterial color={CLOTHING.ghutraWhite} roughness={0.95} />
        </mesh>
      ))}
    </group>
  );
}


/**
 * The cloth of a head covering.
 *
 * A shemagh or a ghutra is a piece of cloth over the head. It covers the
 * crown, comes down past the ears and leaves the face open. It is modelled
 * as a cap over the skull and a band around the sides and the back.
 */
function HeadCloth({
  headWidth,
  headHeight,
  colour,
}: {
  headWidth: number;
  headHeight: number;
  colour: string;
}) {
  // The radius of the skull, so the cloth sits just proud of it.
  const radius = headWidth * 0.55;

  // The band comes down to just below the brow.
  const bandTop = Math.PI * 0.3;
  const bandBottom = Math.PI * 0.62;

  // The opening for the face. The face runs from the brow down to the
  // chin, between the cheeks.
  const faceOpening = Math.PI * 0.36;

  return (
    <group>
      {/* The cap over the crown. */}
      <mesh
        position={[0, headHeight * 0.02, -headWidth * 0.02]}
        scale={[1, 0.94, 1]}
        castShadow
      >
        <sphereGeometry args={[radius, 24, 12, 0, Math.PI * 2, 0, bandTop]} />
        <meshStandardMaterial color={colour} roughness={0.95} />
      </mesh>

      {/* The band down the sides and the back of the head, open at the
          front so the face is clear. */}
      <mesh
        position={[0, headHeight * 0.02, -headWidth * 0.02]}
        scale={[1, 0.94, 1]}
        castShadow
      >
        <sphereGeometry
          args={[
            radius,
            28,
            12,
            Math.PI / 2 + faceOpening,
            Math.PI * 2 - faceOpening * 2,
            bandTop,
            bandBottom - bandTop,
          ]}
        />
        <meshStandardMaterial color={colour} roughness={0.95} />
      </mesh>

      {/* The agal: the black double cord that holds the cloth on the head.
          It circles the head at the rim of the cap, so the rings lie flat
          and are no wider than the head. */}
      {[bandTop, bandTop - 0.07].map((theta) => (
        <mesh
          key={theta}
          position={[0, headHeight * 0.02 + radius * 0.94 * Math.cos(theta), -headWidth * 0.02]}
          rotation={[Math.PI / 2, 0, 0]}
        >
          <torusGeometry args={[radius * Math.sin(theta) * 1.03, headWidth * 0.022, 8, 28]} />
          <meshStandardMaterial color={CLOTHING.agal} roughness={0.7} />
        </mesh>
      ))}
    </group>
  );
}
/**
 * The hair, drawn when the employee is not wearing a head covering.
 */
function Hair({
  style,
  headWidth,
  headHeight,
  material,
}: {
  style: string;
  headWidth: number;
  headHeight: number;
  material: THREE.Material;
}) {
  switch (style) {
    case "long":
      return (
        <group>
          <mesh position={[0, headHeight * 0.06, -headWidth * 0.06]} castShadow>
            <sphereGeometry args={[headWidth * 0.54, 18, 16, 0, Math.PI * 2, 0, Math.PI * 0.62]} />
            <primitive object={material} attach="material" />
          </mesh>
          <mesh position={[0, -headHeight * 0.32, -headWidth * 0.14]} castShadow>
            <capsuleGeometry args={[headWidth * 0.38, headHeight * 0.66, 4, 12]} />
            <primitive object={material} attach="material" />
          </mesh>
        </group>
      );

    case "bob":
      return (
        <group>
          <mesh position={[0, headHeight * 0.05, -headWidth * 0.04]} castShadow>
            <sphereGeometry args={[headWidth * 0.54, 18, 16, 0, Math.PI * 2, 0, Math.PI * 0.66]} />
            <primitive object={material} attach="material" />
          </mesh>
          <mesh position={[0, -headHeight * 0.18, -headWidth * 0.1]} castShadow>
            <sphereGeometry args={[headWidth * 0.48, 16, 14]} />
            <primitive object={material} attach="material" />
          </mesh>
        </group>
      );

    case "ponytail":
      return (
        <group>
          <mesh position={[0, headHeight * 0.07, -headWidth * 0.04]} castShadow>
            <sphereGeometry args={[headWidth * 0.52, 18, 16, 0, Math.PI * 2, 0, Math.PI * 0.6]} />
            <primitive object={material} attach="material" />
          </mesh>
          <mesh
            position={[0, -headHeight * 0.04, -headWidth * 0.5]}
            rotation={[0.45, 0, 0]}
            castShadow
          >
            <capsuleGeometry args={[headWidth * 0.11, headHeight * 0.62, 4, 10]} />
            <primitive object={material} attach="material" />
          </mesh>
        </group>
      );

    case "bun":
      return (
        <group>
          <mesh position={[0, headHeight * 0.07, -headWidth * 0.04]} castShadow>
            <sphereGeometry args={[headWidth * 0.52, 18, 16, 0, Math.PI * 2, 0, Math.PI * 0.6]} />
            <primitive object={material} attach="material" />
          </mesh>
          <mesh position={[0, headHeight * 0.32, -headWidth * 0.36]} castShadow>
            <sphereGeometry args={[headWidth * 0.19, 12, 12]} />
            <primitive object={material} attach="material" />
          </mesh>
        </group>
      );

    case "receding":
      return (
        <group>
          <mesh position={[0, headHeight * 0.02, -headWidth * 0.12]} castShadow>
            <sphereGeometry args={[headWidth * 0.5, 18, 16, 0, Math.PI * 2, 0, Math.PI * 0.42]} />
            <primitive object={material} attach="material" />
          </mesh>
          {[-1, 1].map((side) => (
            <mesh key={side} position={[side * headWidth * 0.45, headHeight * 0.02, 0]}>
              <sphereGeometry args={[headWidth * 0.12, 10, 10]} />
              <primitive object={material} attach="material" />
            </mesh>
          ))}
        </group>
      );

    case "curly":
      return (
        <group>
          <mesh position={[0, headHeight * 0.05, 0]} castShadow>
            <sphereGeometry args={[headWidth * 0.53, 18, 16]} />
            <primitive object={material} attach="material" />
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
              <sphereGeometry args={[headWidth * 0.16, 10, 10]} />
              <primitive object={material} attach="material" />
            </mesh>
          ))}
        </group>
      );

    case "short":
    default:
      return (
        <mesh position={[0, headHeight * 0.05, -headWidth * 0.02]} castShadow>
          <sphereGeometry args={[headWidth * 0.52, 18, 16, 0, Math.PI * 2, 0, Math.PI * 0.55]} />
          <primitive object={material} attach="material" />
        </mesh>
      );
  }
}
