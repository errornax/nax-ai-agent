/**
 * The digital human's appearance.
 *
 * Every employee has a distinct appearance built from the avatar record
 * stored on the employee row. Seven distinct characters must be
 * distinguishable at a glance in the 3D office.
 *
 * The configuration is stored as JSON so it can evolve without a migration,
 * and every field has a default so a partially-specified record still renders.
 *
 * ## Clothing
 *
 * The employees wear ordinary contemporary Saudi professional clothing:
 *
 *   - Men wear a thobe (white or off-white) with a red-and-white shemagh or
 *     a white ghutra and an agal.
 *   - Women wear a contemporary abaya in a muted, refined colour.
 *
 * The `garment` field decides which set is used. It is derived from the
 * employee's `gender` field, which the application already stores, so the
 * clothing always matches the person's identity rather than being guessed
 * from a name or a photo.
 */

export type HairStyle =
  | "short"
  | "bob"
  | "long"
  | "ponytail"
  | "receding"
  | "bun"
  | "curly"
  | "covered";

export type Build = "slim" | "average" | "broad";

export type Accessory = "none" | "glasses" | "lanyard" | "clipboard" | "headset";

/**
 * The traditional garments.
 *
 * `thobe` is the men's ankle-length robe. `abaya` is the women's outer
 * garment. `shemagh` is the red-and-white checked headscarf; `ghutra` is the
 * plain white one.
 */
export type Garment = "thobe" | "abaya";

export type Headwear = "shemagh" | "ghutra" | "none";

export interface AvatarConfig {
  skin: string;
  hair: string;
  hairStyle: HairStyle;
  /** The main garment colour. */
  suit: string;
  shirt: string;
  tie: string;
  accent: string;
  height: number;
  build: Build;
  glasses: boolean;
  beard: boolean;
  accessory: Accessory;
  /** Which traditional garment the employee wears. */
  garment: Garment;
  /** Which head covering, if any. */
  headwear: Headwear;
  /** Whether the abaya is open at the front, showing an inner garment. */
  openAbaya: boolean;
  /** The colour of the visible inner garment, when the abaya is open. */
  innerGarment: string;
}

export const DEFAULT_AVATAR: AvatarConfig = {
  skin: "#e0b48f",
  hair: "#2f2a26",
  hairStyle: "short",
  suit: "#f4f1ea",
  shirt: "#f7f5f0",
  tie: "#2f6b52",
  accent: "#2f6b52",
  height: 1.74,
  build: "average",
  glasses: false,
  beard: false,
  accessory: "none",
  garment: "thobe",
  headwear: "ghutra",
  openAbaya: false,
  innerGarment: "#e8e2d6",
};

/**
 * Parse the stored avatar JSON into a complete configuration.
 *
 * Unknown or missing fields fall back to the defaults, so a malformed record
 * never crashes the 3D scene.
 */
export function parseAvatar(raw: string | null | undefined): AvatarConfig {
  if (!raw) return { ...DEFAULT_AVATAR };

  let parsed: Partial<AvatarConfig>;

  try {
    const value: unknown = JSON.parse(raw);
    if (!value || typeof value !== "object") return { ...DEFAULT_AVATAR };
    parsed = value as Partial<AvatarConfig>;
  } catch {
    return { ...DEFAULT_AVATAR };
  }

  const build = parsed.build;
  const hairStyle = parsed.hairStyle;
  const garment = parsed.garment;
  const headwear = parsed.headwear;
  const accessory = parsed.accessory;

  return {
    skin: typeof parsed.skin === "string" ? parsed.skin : DEFAULT_AVATAR.skin,
    hair: typeof parsed.hair === "string" ? parsed.hair : DEFAULT_AVATAR.hair,
    hairStyle:
      hairStyle && HAIR_STYLES.includes(hairStyle) ? hairStyle : DEFAULT_AVATAR.hairStyle,
    suit: typeof parsed.suit === "string" ? parsed.suit : DEFAULT_AVATAR.suit,
    shirt: typeof parsed.shirt === "string" ? parsed.shirt : DEFAULT_AVATAR.shirt,
    tie: typeof parsed.tie === "string" ? parsed.tie : DEFAULT_AVATAR.tie,
    accent: typeof parsed.accent === "string" ? parsed.accent : DEFAULT_AVATAR.accent,
    height:
      typeof parsed.height === "number" && parsed.height > 0.5 && parsed.height < 2.4
        ? parsed.height
        : DEFAULT_AVATAR.height,
    build: build && BUILDS.includes(build) ? build : DEFAULT_AVATAR.build,
    glasses: parsed.glasses === true,
    beard: parsed.beard === true,
    accessory:
      accessory && ACCESSORIES.includes(accessory) ? accessory : DEFAULT_AVATAR.accessory,
    garment: garment && GARMENTS.includes(garment) ? garment : DEFAULT_AVATAR.garment,
    headwear: headwear && HEADWEARS.includes(headwear) ? headwear : DEFAULT_AVATAR.headwear,
    openAbaya: parsed.openAbaya === true,
    innerGarment:
      typeof parsed.innerGarment === "string" ? parsed.innerGarment : DEFAULT_AVATAR.innerGarment,
  };
}

export const HAIR_STYLES: HairStyle[] = [
  "short",
  "bob",
  "long",
  "ponytail",
  "receding",
  "bun",
  "curly",
  "covered",
];

export const BUILDS: Build[] = ["slim", "average", "broad"];

export const ACCESSORIES: Accessory[] = [
  "none",
  "glasses",
  "lanyard",
  "clipboard",
  "headset",
];

export const GARMENTS: Garment[] = ["thobe", "abaya"];

export const HEADWEARS: Headwear[] = ["shemagh", "ghutra", "none"];

/**
 * The body proportions for a build, as a multiplier on the base width.
 */
export function buildWidth(build: Build): number {
  if (build === "slim") return 0.9;
  if (build === "broad") return 1.1;
  return 1;
}

/**
 * The body proportions, as a fraction of the total height.
 *
 * The proportions are roughly 1:7.5 for the head, which is what makes a
 * figure read as a person rather than as a stack of primitives.
 */
export const BODY_PROPORTIONS = {
  head: 0.128,
  neck: 0.028,
  torso: 0.31,
  hips: 0.1,
  upperLeg: 0.21,
  lowerLeg: 0.19,
  upperArm: 0.155,
  lowerArm: 0.145,
} as const;
