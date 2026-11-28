/**
 * The digital human's appearance.
 *
 * Every employee has a distinct appearance built from the avatar record
 * seeded in `prisma/seed.ts`: skin tone, hair colour and style, suit colour,
 * shirt, tie, build and height. Seven distinct characters must be
 * distinguishable at a glance in the 3D office.
 *
 * The configuration is stored as JSON so it can evolve without a migration,
 * and every field has a default so a partially-specified record still renders.
 */

export type HairStyle =
  | "short"
  | "bob"
  | "long"
  | "ponytail"
  | "receding"
  | "bun"
  | "curly";

export type Build = "slim" | "average" | "broad";

export type Accessory = "none" | "glasses" | "lanyard" | "clipboard" | "headset";

export interface AvatarConfig {
  skin: string;
  hair: string;
  hairStyle: HairStyle;
  suit: string;
  shirt: string;
  tie: string;
  accent: string;
  height: number;
  build: Build;
  glasses: boolean;
  beard: boolean;
  accessory: Accessory;
}

export const DEFAULT_AVATAR: AvatarConfig = {
  skin: "#e0b48f",
  hair: "#2f2a26",
  hairStyle: "short",
  suit: "#3b4a6b",
  shirt: "#ffffff",
  tie: "#38bdf8",
  accent: "#38bdf8",
  height: 1.74,
  build: "average",
  glasses: false,
  beard: false,
  accessory: "none",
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
      parsed.accessory && ACCESSORIES.includes(parsed.accessory)
        ? parsed.accessory
        : DEFAULT_AVATAR.accessory,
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
];

export const BUILDS: Build[] = ["slim", "average", "broad"];

export const ACCESSORIES: Accessory[] = [
  "none",
  "glasses",
  "lanyard",
  "clipboard",
  "headset",
];

/**
 * The body proportions for a build, as a multiplier on the base width.
 */
export function buildWidth(build: Build): number {
  if (build === "slim") return 0.88;
  if (build === "broad") return 1.14;
  return 1;
}

/**
 * The height of each body segment, as a fraction of the total height.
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
