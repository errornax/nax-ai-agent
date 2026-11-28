"use client";

import { useEffect, useRef } from "react";
import { useThree } from "@react-three/fiber";
import * as THREE from "three";

export type CameraMode = "orbit" | "top" | "isometric";

interface CameraControllerProps {
  mode: CameraMode;
  /** The point the camera should focus on, in metres. */
  focus?: { x: number; z: number } | null;
  /** Called when the user drags the camera, so the UI can clear the focus. */
  onManualControl?: () => void;
}

/**
 * The camera rig.
 *
 * Three modes:
 *   - `orbit` turns around the office at eye level.
 *   - `top` looks straight down, which is the clearest view of the floor plan.
 *   - `isometric` uses an angled orthographic-like perspective, which reads
 *     as an architectural drawing.
 *
 * The camera eases to its target rather than snapping, so changing mode or
 * focusing a department feels calm rather than jarring.
 */
export function CameraController({
  mode,
  focus,
  onManualControl,
}: CameraControllerProps) {
  const { camera, controls } = useThree();
  const target = useRef(new THREE.Vector3(0, 0, 0));
  const isDragging = useRef(false);

  // Ease the camera toward its target on every frame.
  useEffect(() => {
    const controlsObject = controls as unknown as {
      target?: THREE.Vector3;
      update?: () => void;
    } | null;

    let animationFrame = 0;

    const tick = () => {
      animationFrame = requestAnimationFrame(tick);

      if (isDragging.current) return;

      const desired = new THREE.Vector3();

      if (mode === "top") {
        desired.set(focus?.x ?? 0, 34, focus?.z ?? 0);
        camera.position.lerp(desired, 0.08);
        if (controlsObject?.target) {
          controlsObject.target.lerp(new THREE.Vector3(focus?.x ?? 0, 0, focus?.z ?? 0), 0.12);
        }
      } else if (mode === "isometric") {
        desired.set(
          (focus?.x ?? 0) + 20,
          20,
          (focus?.z ?? 0) + 20,
        );
        camera.position.lerp(desired, 0.06);
        if (controlsObject?.target) {
          controlsObject.target.lerp(new THREE.Vector3(focus?.x ?? 0, 0, focus?.z ?? 0), 0.12);
        }
      } else {
        // Orbit: stay at a human height and drift toward the focus.
        desired.set(
          (focus?.x ?? 0) + 14,
          8,
          (focus?.z ?? 0) + 16,
        );
        camera.position.lerp(desired, 0.05);
        if (controlsObject?.target) {
          controlsObject.target.lerp(new THREE.Vector3(focus?.x ?? 0, 1, focus?.z ?? 0), 0.1);
        }
      }

      controlsObject?.update?.();
    };

    tick();

    return () => cancelAnimationFrame(animationFrame);
  }, [camera, controls, mode, focus?.x, focus?.z]);

  // When the user takes control, stop the rig from pulling the camera back.
  useEffect(() => {
    const controlsObject = controls as unknown as {
      addEventListener?: (event: string, handler: () => void) => void;
      removeEventListener?: (event: string, handler: () => void) => void;
    } | null;

    const handleStart = () => {
      isDragging.current = true;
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
