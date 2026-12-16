/**
 * The office's shared geometry.
 *
 * Every mesh in the scene reuses these. Building them once and sharing them
 * keeps the draw call count and the GPU memory low, and it means a desk in
 * the finance department costs the same as a desk in the executive office.
 */

import { useMemo } from "react";
import * as THREE from "three";

/**
 * A small library of geometries shared by the whole scene.
 */
export function useOfficeGeometries() {
  return useMemo(
    () => ({
      /** A unit cube, scaled into place. */
      box: new THREE.BoxGeometry(1, 1, 1),
      /** A unit cylinder with enough sides to look round. */
      cylinder: new THREE.CylinderGeometry(1, 1, 1, 20),
      /** A short cylinder, for table tops and round seats. */
      shortCylinder: new THREE.CylinderGeometry(1, 1, 1, 32),
      /** A cone, for the shemagh's drape and the coffee cups. */
      cone: new THREE.ConeGeometry(1, 1, 16),
      /** A sphere. */
      sphere: new THREE.SphereGeometry(1, 20, 16),
      /** A low sphere, for heads and rounded furniture. */
      capsule: new THREE.CapsuleGeometry(1, 1, 4, 12),
      /** A unit plane on the XZ ground. */
      plane: new THREE.PlaneGeometry(1, 1),
      /** A torus, for chair bases and the selection ring. */
      torus: new THREE.TorusGeometry(1, 0.06, 10, 28),
    }),
    [],
  );
}

export type OfficeGeometries = ReturnType<typeof useOfficeGeometries>;

/**
 * A small library of materials shared by the whole scene.
 *
 * Materials are created once, so the renderer can batch them and the
 * scene does not recompile a shader for every chair.
 */
export function useOfficeMaterials() {
  return useMemo(
    () => ({
      oak: new THREE.MeshStandardMaterial({ color: "#8a6444", roughness: 0.62, metalness: 0.03 }),
      oakDark: new THREE.MeshStandardMaterial({ color: "#6b4c33", roughness: 0.6, metalness: 0.03 }),
      plaster: new THREE.MeshStandardMaterial({ color: "#efe9e0", roughness: 0.92, metalness: 0 }),
      ceiling: new THREE.MeshStandardMaterial({ color: "#f6f2ec", roughness: 0.95, metalness: 0 }),
      stone: new THREE.MeshStandardMaterial({ color: "#cfc7bb", roughness: 0.78, metalness: 0.02 }),
      stoneInset: new THREE.MeshStandardMaterial({ color: "#c3b9aa", roughness: 0.82, metalness: 0.02 }),
      charcoal: new THREE.MeshStandardMaterial({ color: "#2b2b2e", roughness: 0.48, metalness: 0.28 }),
      metal: new THREE.MeshStandardMaterial({ color: "#a8a8a4", roughness: 0.36, metalness: 0.72 }),
      metalDark: new THREE.MeshStandardMaterial({ color: "#62686a", roughness: 0.38, metalness: 0.52 }),
      glass: new THREE.MeshPhysicalMaterial({
        color: "#dfe9e6",
        transparent: true,
        opacity: 0.16,
        roughness: 0.04,
        metalness: 0,
        transmission: 0.72,
        thickness: 0.35,
        side: THREE.DoubleSide,
      }),
      screen: new THREE.MeshStandardMaterial({
        color: "#1d2b26",
        emissive: "#2f6b52",
        emissiveIntensity: 0.35,
        roughness: 0.24,
      }),
      lamp: new THREE.MeshStandardMaterial({
        color: "#fff6e6",
        emissive: "#fff2dc",
        emissiveIntensity: 0.85,
        roughness: 0.7,
      }),
      fabric: new THREE.MeshStandardMaterial({ color: "#c8b49a", roughness: 0.96, metalness: 0 }),
      fabricDark: new THREE.MeshStandardMaterial({ color: "#8d8271", roughness: 0.96, metalness: 0 }),
      seatingTeal: new THREE.MeshStandardMaterial({ color: "#4f6f6a", roughness: 0.95, metalness: 0 }),
      rug: new THREE.MeshStandardMaterial({ color: "#d8cbb6", roughness: 1, metalness: 0 }),
      plant: new THREE.MeshStandardMaterial({ color: "#4f7a55", roughness: 0.88, metalness: 0 }),
      plantPot: new THREE.MeshStandardMaterial({ color: "#b9a48c", roughness: 0.85, metalness: 0 }),
      water: new THREE.MeshStandardMaterial({ color: "#9fb6b8", roughness: 0.35, metalness: 0.1 }),
    }),
    [],
  );
}

export type OfficeMaterials = ReturnType<typeof useOfficeMaterials>;
