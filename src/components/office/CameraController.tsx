"use client";

import { useEffect, useRef } from "react";
import { useThree } from "@react-three/fiber";
import * as THREE from "three";

export type CameraMode = "orbit" | "isometric" | "top" | "walk";

interface CameraControllerProps {
  mode: CameraMode;
  /** The point the camera should focus on, in metres. */
  focus?: { x: number; z: number } | null;
  /** Called when the user drags the camera, so the UI can clear the focus. */
  onManualControl?: () => void;
  /** Called when the user has finished moving the camera by hand. */
  onSettled?: () => void;
  /**
   * Whether the camera is framing one person.
   *
   * When an individual employee is selected the camera moves in to a
   * portrait distance, because the point of selecting someone is to see
   * them. A department focus keeps the wider architectural framing.
   */
  portrait?: boolean;
}

/**
 * The camera rig.
 *
 * Four modes:
 *   - `isometric` is the default: an angled architectural view of the whole
 *     floor plate.
 *   - `orbit` turns around the office at a low, human height.
 *   - `top` looks straight down, which is the clearest read of the plan.
 *   - `walk` drops to eye level inside the building, which is how the
 *     office feels when you are in it.
 *
 * The camera eases toward its target rather than snapping, and it always
 * stays inside a bounded box, so it can never end up inside a wall or
 * underneath the floor.
 */
export function CameraController({
  mode,
  focus,
  onManualControl,
  onSettled,
  portrait = false,
}: CameraControllerProps) {
  const { camera, controls } = useThree();
  const target = useRef(new THREE.Vector3(0, 0, 0));
  const isDragging = useRef(false);
  const hasSettled = useRef(false);

  const focusX = focus?.x ?? 0;
  const focusZ = focus?.z ?? 0;

  // Ease the camera toward its target on every frame.
  useEffect(() => {
    const controlsObject = controls as unknown as {
      target?: THREE.Vector3;
      update?: () => void;
    } | null;

    let animationFrame = 0;

    const tick = () => {
      animationFrame = requestAnimationFrame(tick);

      // A development-only override, so a browser test can hold the camera
      // still for a close-up photograph. It is never present in a
      // production build.
      const freeCamera =
        process.env.NODE_ENV !== "production" &&
        typeof window !== "undefined" &&
        (window as unknown as { __nexusOfficeFreeCamera?: boolean })
          .__nexusOfficeFreeCamera === true;
      if (freeCamera) return;

      // While the user is dragging, the rig does not fight them.
      if (isDragging.current) {
        hasSettled.current = false;
        return;
      }

      const desired = new THREE.Vector3();
      const lookAt = new THREE.Vector3(focusX, 0.9, focusZ);

      if (mode === "top") {
        desired.set(focusX, 22, focusZ + 0.01);
        lookAt.set(focusX, 0, focusZ);
      } else if (mode === "walk") {
        // Eye level, standing just outside the focused room.
        desired.set(focusX + 6.5, 1.72, focusZ + 6.5);
        lookAt.set(focusX, 1.6, focusZ);
      } else if (mode === "orbit") {
        if (portrait) {
          desired.set(focusX + 3.4, 2.4, focusZ + 4.0);
          lookAt.set(focusX, 1.2, focusZ);
        } else {
          desired.set(focusX + 9, 7, focusZ + 10);
          lookAt.set(focusX, 1.2, focusZ);
        }
      } else if (portrait) {
        // A portrait: close enough to see the person, angled slightly down.
        desired.set(focusX + 2.6, 2.1, focusZ + 3.1);
        lookAt.set(focusX, 1.15, focusZ);
      } else {
        // Isometric: the default architectural view.
        desired.set(focusX + 11, 13, focusZ + 12);
        lookAt.set(focusX, 0.6, focusZ);
      }

      // Never let the camera go below the floor or outside the building.
      desired.y = Math.max(1.2, desired.y);
      desired.x = THREE.MathUtils.clamp(desired.x, -34, 34);
      desired.z = THREE.MathUtils.clamp(desired.z, -38, 38);

      const before = camera.position.clone();

      camera.position.lerp(desired, mode === "walk" ? 0.045 : 0.07);

      if (controlsObject?.target) {
        controlsObject.target.lerp(lookAt, 0.09);
      }

      controlsObject?.update?.();

      // Tell the UI when the camera has come to rest, so it can re-enable
      // the "focus" buttons.
      if (!hasSettled.current && before.distanceTo(camera.position) < 0.02) {
        hasSettled.current = true;
        onSettled?.();
      }
    };

    tick();

    return () => cancelAnimationFrame(animationFrame);
  }, [camera, controls, mode, focusX, focusZ, onSettled]);

  // When the user takes control, stop the rig from pulling the camera back.
  useEffect(() => {
    const controlsObject = controls as unknown as {
      addEventListener?: (event: string, handler: () => void) => void;
      removeEventListener?: (event: string, handler: () => void) => void;
    } | null;

    const handleStart = () => {
      isDragging.current = true;
      hasSettled.current = false;
      onManualControl?.();
    };

    const handleEnd = () => {
      isDragging.current = false;
    };

    controlsObject?.addEventListener?.("start", handleStart);
    controlsObject?.addEventListener?.("end", handleEnd);

    return () => {
      controlsObject?.removeEventListener?.("start", handleStart);
      controlsObject?.removeEventListener?.("end", handleEnd);
    };
  }, [controls, onManualControl]);

  return null;
}
