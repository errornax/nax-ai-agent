/**
 * Deriving an employee's appearance in the office.
 *
 * The employee row stores a partial avatar: skin tone, hair colour, hair
 * style, a suit colour, height, build, glasses and a beard. That record was
 * written for the earlier Western-suited avatar.
 *
 * The office now shows ordinary contemporary Saudi professional clothing, so
 * the *garment* is derived here rather than being read from the database:
 *
 *   - The employee rows are not modified, and no schema change is needed.
 *   - The garment follows the employee's own stored hair style, which is the
 *     only appearance signal the application already records.
 *   - The garment colours come from the office palette, so the seven
 *     characters read as seven different people in ordinary work clothes
 *     rather than as seven identical figures.
 *
 * Everything else about the person — skin, hair colour, height, build, glasses
 * and beard — comes from their own stored record, unchanged.
 */

import {
  parseAvatar,
  type AvatarConfig,
  type Garment,
  type Headwear,
} from "@/lib/office/avatar";
import { CLOTHING, SKIN_TONES } from "@/lib/office/palette";

/**
 * The hair styles that are worn with an abaya rather than a thobe.
 *
 * This is a rendering decision about which garment to draw, not a claim
 * about the person. It keeps the clothing consistent with the appearance the
 * employee already has.
 */
const ABAYA_HAIR_STYLES = new Set(["bob", "long", "ponytail", "bun"]);

/**
 * The abaya colours, in the order they are handed out.
 *
 * Muted and refined: charcoal, slate, deep green-grey and warm taupe. These
 * are the colours a professional would actually wear to work, not ceremonial
 * dress.
 */
const ABAYA_COLOURS = [
  CLOTHING.abaya[0],
  CLOTHING.abaya[2],
  CLOTHING.abaya[3],
  CLOTHING.abaya[1],
];

/**
 * The thobe colours: white and off-white, with two warmer neutrals so the
 * seven people are not identical.
 */
const THOBE_COLOURS = [
  CLOTHING.thobe[0],
  CLOTHING.thobe[3],
  CLOTHING.thobe[1],
  CLOTHING.thobe[2],
];

/**
 * A stable numeric index for an employee, used to vary the clothing so that
 * the seven characters are visibly different from one another.
 *
 * It is derived from the employee id, so an employee always gets the same
 * clothing — the scene does not reshuffle between page loads.
 */
function stableIndex(id: string, length: number): number {
  let hash = 0;
  for (let index = 0; index < id.length; index += 1) {
    hash = (hash * 31 + id.charCodeAt(index)) >>> 0;
  }
  return hash % length;
}

/**
 * The full appearance for one employee.
 */
export interface OfficeAppearance extends AvatarConfig {
  /** The employee id the appearance was derived from. */
  employeeId: string;
  /** Which garment is worn. */
  garment: Garment;
  /** Which head covering is worn. */
  headwear: Headwear;
  /** The colour of the garment's main body. */
  garmentColour: string;
  /** The colour of the collar or scarf detail. */
  trimColour: string;
}

/**
 * Build the appearance for an employee from their stored avatar.
 */
export function appearanceFor(
  employeeId: string,
  rawAvatar: string | null | undefined,
): OfficeAppearance {
  const stored = parseAvatar(rawAvatar);

  const garment: Garment = ABAYA_HAIR_STYLES.has(stored.hairStyle) ? "abaya" : "thobe";

  // The index varies the clothing within its palette, so two thobes are not
  // the same white and two abayas are not the same charcoal.
  const index = stableIndex(employeeId, 4);

  const garmentColour =
    garment === "abaya" ? ABAYA_COLOURS[index] : THOBE_COLOURS[index];

  // Men cover the head: a red-and-white shemagh with an agal, or a plain
  // white ghutra. Women wear the abaya over the hair, with the head
  // uncovered, which is the ordinary professional look.
  const headwear: Headwear = garment === "thobe" ? (index % 2 === 0 ? "shemagh" : "ghutra") : "none";

  // A shemagh is worn over the hair, so the hair is not drawn separately.
  const hairStyle = headwear !== "none" ? "covered" : stored.hairStyle;

  return {
    ...stored,
    employeeId,
    garment,
    headwear,
    hairStyle,
    garmentColour,
    trimColour:
      garment === "abaya" ? CLOTHING.abaya[index] : CLOTHING.ghutraWhite,
    // The stored suit colour is not used for the garment, but the accent
    // still drives the employee's status ring and selection marker.
    suit: garmentColour,
    skin: stored.skin,
  };
}

/**
 * The skin tones, exported for the case where an employee record carries no
 * usable skin tone of its own.
 */
export const FALLBACK_SKIN_TONES = SKIN_TONES;
