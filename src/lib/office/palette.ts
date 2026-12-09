/**
 * The office's visual language.
 *
 * A premium contemporary Saudi corporate interior: warm neutrals, natural
 * oak, soft beige, warm white, muted green and dark charcoal, with a small
 * amount of brushed metal and glass.
 *
 * Nothing here is neon. Nothing glows. The palette is deliberately low
 * contrast and warm so that the people in the office read as the subject
 * rather than the furniture.
 */

export const PALETTE = {
  /** The building's floor slab. */
  floorStone: "#cfc7bb",
  /** A warmer inset floor for the department areas. */
  floorInset: "#c3b9aa",
  /** The oak used for desks, tables and the reception counter. */
  oak: "#8a6444",
  /** A darker oak for desk edges and table plinths. */
  oakDark: "#6b4c33",
  /** Warm white plaster for the solid walls. */
  plaster: "#efe9e0",
  /** A slightly deeper plaster for the ceiling. */
  ceiling: "#f6f2ec",
  /** Charcoal for the frames, monitors and hardware. */
  charcoal: "#2b2b2e",
  /** Muted green — the brand accent for screens and signage. */
  brandGreen: "#2f6b52",
  /** A lighter green for lit screens. */
  brandGreenLit: "#4a8f6f",
  /** Beige for soft furnishings. */
  beige: "#c8b49a",
  /** Sand, used for rugs and the break area. */
  sand: "#d8cbb6",
  /** Brushed aluminium for handles, trims and chair bases. */
  metal: "#a8a8a4",
  /** Darker metal for monitor frames. */
  metalDark: "#4a4a4c",
  /** Muted teal for accent seating. */
  seatingTeal: "#4f6f6a",
  /** Warm off-white for the light panels. */
  lamp: "#fff6e6",
} as const;

/**
 * The Saudi national accent, used sparingly on the reception wall and the
 * boardroom screen. It is a deep, dignified green rather than a bright one.
 */
export const NATIONAL_GREEN = "#1f5c43";

/**
 * The clothing palette for the employees.
 *
 * These are ordinary, contemporary Saudi professional clothes: white and
 * off-white thobes, and refined abayas in muted, dignified colours.
 */
export const CLOTHING = {
  /** The thobe body colours. */
  thobe: ["#f4f1ea", "#ece7dc", "#e2ddd2", "#f7f5f0"],
  /** The abaya body colours — muted, professional, not ceremonial. */
  abaya: ["#3c4348", "#4a4f57", "#2f3a3d", "#5a5148"],
  /** Shemagh reds. */
  shemaghRed: "#b23a3a",
  /** Ghutra whites. */
  ghutraWhite: "#f7f5f0",
  /** Agal black. */
  agal: "#1c1c1e",
  /** Shoe leather. */
  leather: "#3b2f28",
} as const;

/**
 * The skin tones used for the employees.
 *
 * A realistic range of human skin tones, so the seven characters look like
 * seven different people rather than seven copies of one.
 */
export const SKIN_TONES = [
  "#e8c39e",
  "#d8a97c",
  "#c88e63",
  "#b3764f",
  "#e0b48f",
  "#c9a07a",
  "#a8674a",
] as const;
